// Promt notes — HTTP routes on top of the DSH web server.
// Every response is JSON; handlers never leak filesystem paths or stacks.

import { LIMITS, StoreError } from './store.mjs'

const STATE_PATH = '/api-promt-notes/state'
const SAVE_PATH = '/api-promt-notes/save'
const IMPORT_PATH = '/api-promt-notes/import'

function sendJson(res, status, payload) {
  if (res.writableEnded) return
  const body = Buffer.from(JSON.stringify(payload), 'utf8')
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Content-Length', body.length)
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.end(body)
}

function fail(res, status, code, extra) {
  sendJson(res, status, { ok: false, code, ...(extra || {}) })
}

function isJsonContentType(value) {
  if (typeof value !== 'string') return false
  const mediaType = value.split(';', 1)[0].trim().toLowerCase()
  return mediaType === 'application/json'
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let settled = false
    let size = 0
    const chunks = []

    const finish = (fn, value) => {
      if (settled) return
      settled = true
      req.removeListener('data', onData)
      req.removeListener('end', onEnd)
      req.removeListener('error', onError)
      fn(value)
    }
    const onData = (chunk) => {
      size += chunk.length
      if (size > limit) {
        finish(reject, new StoreError('payload_too_large', 413))
        // Stop consuming the oversized body but let Node drain and close the
        // socket after the 413 response; pausing alone leaves it hanging.
        try {
          req.resume()
        } catch {
          // The request may already be destroyed by the peer.
        }
        return
      }
      chunks.push(chunk)
    }
    const onEnd = () => finish(resolve, Buffer.concat(chunks).toString('utf8'))
    const onError = (error) => finish(reject, error)

    req.on('data', onData)
    req.on('end', onEnd)
    req.on('error', onError)
  })
}

function contentLength(req) {
  const raw = req.headers['content-length']
  if (raw === undefined) return null
  if (!/^\d+$/.test(raw)) return -1
  return Number(raw)
}

async function readJson(req) {
  if (!isJsonContentType(req.headers['content-type'])) {
    throw new StoreError('invalid_content_type', 400)
  }
  if (req.headers['x-promt-notes'] !== '1') {
    throw new StoreError('missing_header', 400)
  }

  const length = contentLength(req)
  if (length === -1) throw new StoreError('invalid_payload', 400)
  if (length !== null && length > LIMITS.requestBytes) {
    throw new StoreError('payload_too_large', 413)
  }

  const text = await readBody(req, LIMITS.requestBytes)
  if (text.trim() === '') throw new StoreError('invalid_json', 400)

  try {
    return JSON.parse(text)
  } catch {
    throw new StoreError('invalid_json', 400)
  }
}

function errorPayload(error) {
  if (error instanceof StoreError) {
    if (error.status >= 500) return { status: 500, body: { ok: false, code: 'storage_error' } }
    return {
      status: error.status,
      body: { ok: false, code: error.code, ...(error.extra || {}) },
    }
  }
  return { status: 500, body: { ok: false, code: 'storage_error' } }
}

async function handleState(req, res, store) {
  const state = await store.state()
  sendJson(res, 200, {
    ok: true,
    version: state.version,
    revision: state.revision,
    updatedAt: state.updatedAt,
    settings: state.settings,
    notes: state.notes,
    limits: LIMITS,
    recovered: state.recovered === true,
  })
}

async function handleSave(req, res, store) {
  const body = await readJson(req)
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new StoreError('invalid_payload', 400)
  }
  const result = await store.save({
    baseRevision: body.baseRevision,
    settings: body.settings,
    notes: body.notes,
  })
  sendJson(res, 200, {
    ok: true,
    revision: result.revision,
    updatedAt: result.updatedAt,
  })
}

async function handleImport(req, res, store) {
  const body = await readJson(req)
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw new StoreError('invalid_payload', 400)
  }
  const result = await store.import({
    mode: body.mode,
    backup: body.backup,
  })
  sendJson(res, 200, {
    ok: true,
    revision: result.revision,
    updatedAt: result.updatedAt,
    summary: result.summary,
  })
}

function makeHandler(method, handler, connection, store, log) {
  return async (req, res) => {
    try {
      // Connection owns the DSH Host/Origin fence and browser-cookie check.
      // Reject before method/body inspection so unauthenticated callers learn
      // nothing about the API and cannot reach the store.
      let rejection
      try {
        rejection = connection.requestRejection({ headers: req.headers })
      } catch {
        rejection = 401
      }
      if (rejection !== undefined) {
        fail(res, rejection === 403 ? 403 : 401, rejection === 403 ? 'forbidden' : 'unauthorized')
        return
      }
      if (req.method !== method) {
        res.setHeader('Allow', method)
        fail(res, 405, 'method_not_allowed')
        return
      }
      await handler(req, res, store)
    } catch (error) {
      const { status, body } = errorPayload(error)
      if (status >= 500 && log) log('promt-notes: request failed: %s', error && error.code)
      if (!res.headersSent) {
        const extra = {}
        if (body.revision !== undefined) {
          extra.revision = body.revision
          extra.updatedAt = body.updatedAt
        }
        if (body.reason !== undefined) extra.reason = body.reason
        if (status === 413) {
          // Do not keep an oversized upload connection open: ask for close and
          // destroy the request stream once the JSON error has been flushed.
          res.setHeader('Connection', 'close')
          if (typeof res.once === 'function' && typeof req.destroy === 'function') {
            res.once('finish', () => {
              try {
                req.destroy()
              } catch {
                // Best effort teardown.
              }
            })
          }
        }
        fail(res, status, body.code, Object.keys(extra).length ? extra : undefined)
      } else if (!res.writableEnded) {
        res.destroy()
      }
    }
  }
}

/**
 * Register all plugin routes. Returns a disposer that removes exactly the
 * routes registered here; safe to call repeatedly (e.g. plugin restart).
 */
export function registerRoutes(webServer, connection, store, log) {
  if (!connection || typeof connection.requestRejection !== 'function') {
    throw new Error('promt-notes: connection service is required for HTTP routes')
  }
  const routes = [
    { kind: 'exact', path: STATE_PATH, method: 'GET', handler: handleState },
    { kind: 'exact', path: SAVE_PATH, method: 'POST', handler: handleSave },
    { kind: 'exact', path: IMPORT_PATH, method: 'POST', handler: handleImport },
  ]
  const disposers = []
  try {
    for (const route of routes) {
      disposers.push(
        webServer.register({
          kind: route.kind,
          path: route.path,
          handler: makeHandler(route.method, route.handler, connection, store, log),
        }),
      )
    }
  } catch (error) {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // Best effort: the original registration error is what matters.
      }
    }
    throw error
  }
  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        // Disposing twice must never break plugin teardown.
      }
    }
  }
}
