import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fsp } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import { createStore, DEFAULT_SETTINGS, StoreError } from '../lib/store.mjs'
import { registerRoutes } from '../lib/http.mjs'

const CLOCK = new Date('2026-12-02T10:00:00.000Z')
const clock = () => new Date(CLOCK.getTime())
const NOTE_ID = '11111111-1111-4111-8111-111111111111'

async function tempHome() {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'promt-notes-http-'))
}

function fakeServer() {
  const routes = new Map()
  return {
    routes,
    register(route) {
      const key = `${route.kind}:${route.path}`
      if (routes.has(key)) throw new Error(`duplicate ${key}`)
      routes.set(key, route)
      return () => routes.delete(key)
    },
  }
}

function mockResponse() {
  return {
    statusCode: 0,
    headers: {},
    headersSent: false,
    writableEnded: false,
    body: null,
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value
    },
    destroy() {},
    once(event, handler) {
      if (event === 'finish') this.onFinish = handler
      return this
    },
    end(chunk) {
      this.body = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk || '')
      this.headersSent = true
      this.writableEnded = true
      if (this.onFinish) this.onFinish()
    },
  }
}

function mockRequest(method, body, headers = {}) {
  const payload = body === undefined ? Buffer.alloc(0) : Buffer.from(body)
  const req = Readable.from(payload.length ? [payload] : [])
  req.method = method
  req.headers = Object.assign(
    {
      'content-type': 'application/json',
      'content-length': String(payload.length),
      'x-promt-notes': '1',
    },
    headers,
  )
  return req
}

async function call(route, method, body, headers) {
  const res = mockResponse()
  await route.handler(mockRequest(method, body, headers), res)
  const parsed = res.body ? JSON.parse(res.body) : null
  return { status: res.statusCode, headers: res.headers, body: parsed }
}

const allowAll = { requestRejection: () => undefined }

async function setup(connection = allowAll) {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  const server = fakeServer()
  const dispose = registerRoutes(server, connection, store, () => {})
  const route = (suffix) => server.routes.get(`exact:/api-promt-notes/${suffix}`)
  return { home, store, server, dispose, route }
}

test('refuses to register routes without the connection service', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  const server = fakeServer()
  assert.throws(() => registerRoutes(server, undefined, store, () => {}), /connection service is required/)
  assert.equal(server.routes.size, 0)
})

test('registers exactly the three contract routes and disposes them', async () => {
  const ctx = await setup()
  assert.deepEqual([...ctx.server.routes.keys()].sort(), [
    'exact:/api-promt-notes/import',
    'exact:/api-promt-notes/save',
    'exact:/api-promt-notes/state',
  ])
  ctx.dispose()
  assert.equal(ctx.server.routes.size, 0)
})

test('rejects unauthenticated requests before method and body validation', async () => {
  const ctx = await setup({ requestRejection: () => 401 })
  for (const [suffix, method] of [['state', 'GET'], ['save', 'POST'], ['import', 'POST']]) {
    const response = await call(ctx.route(suffix), method, method === 'POST' ? '{}' : undefined)
    assert.equal(response.status, 401)
    assert.deepEqual(response.body, { ok: false, code: 'unauthorized' })
  }
  const wrongMethod = await call(ctx.route('save'), 'GET')
  assert.equal(wrongMethod.status, 401)
})

test('rejects untrusted Host/Origin requests with 403', async () => {
  const ctx = await setup({ requestRejection: () => 403 })
  const response = await call(ctx.route('state'), 'GET')
  assert.equal(response.status, 403)
  assert.deepEqual(response.body, { ok: false, code: 'forbidden' })
})

test('GET /state returns the state envelope and no-store caching headers', async () => {
  const ctx = await setup()
  const response = await call(ctx.route('state'), 'GET')
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.version, 1)
  assert.equal(response.body.revision, 0)
  assert.deepEqual(response.body.settings, DEFAULT_SETTINGS)
  assert.deepEqual(response.body.notes, [])
  assert.equal(response.body.limits.title, 120)
  assert.equal(response.headers['cache-control'], 'no-store')
  assert.equal(response.headers['content-type'], 'application/json; charset=utf-8')
})

test('POST /save requires the marker header and a JSON content type', async () => {
  const ctx = await setup()
  let response = await call(ctx.route('save'), 'POST', '{}', { 'x-promt-notes': '' })
  assert.equal(response.status, 400)
  assert.deepEqual(response.body, { ok: false, code: 'missing_header' })

  response = await call(ctx.route('save'), 'POST', '{}', { 'content-type': 'text/plain' })
  assert.equal(response.status, 400)
  assert.deepEqual(response.body, { ok: false, code: 'invalid_content_type' })

  response = await call(ctx.route('save'), 'POST', '{')
  assert.equal(response.status, 400)
  assert.deepEqual(response.body, { ok: false, code: 'invalid_json' })
})

test('POST /save writes a note and reports 409 with the current revision', async () => {
  const ctx = await setup()
  const payload = {
    baseRevision: 0,
    settings: DEFAULT_SETTINGS,
    notes: [{ id: NOTE_ID, title: 'Alpha', body: 'Body', color: '#E5484D' }],
  }
  let response = await call(ctx.route('save'), 'POST', JSON.stringify(payload))
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  assert.equal(response.body.revision, 1)

  response = await call(ctx.route('save'), 'POST', JSON.stringify(payload))
  assert.equal(response.status, 409)
  assert.deepEqual(response.body, {
    ok: false,
    code: 'revision_conflict',
    revision: 1,
    updatedAt: CLOCK.toISOString(),
  })
})

test('POST /save enforces the 25 MiB request limit from content-length', async () => {
  const ctx = await setup()
  const response = await call(ctx.route('save'), 'POST', '{}', { 'content-length': String(26214401) })
  assert.equal(response.status, 413)
  assert.deepEqual(response.body, { ok: false, code: 'payload_too_large' })
})

test('methods outside the contract return 405 and wrong bodies are rejected', async () => {
  const ctx = await setup()
  let response = await call(ctx.route('save'), 'GET')
  assert.equal(response.status, 405)
  assert.equal(response.body.code, 'method_not_allowed')

  response = await call(ctx.route('state'), 'POST', '{}')
  assert.equal(response.status, 405)

  response = await call(ctx.route('save'), 'POST', JSON.stringify({ baseRevision: 0, settings: [], notes: [] }))
  assert.equal(response.status, 400)
  assert.equal(response.body.code, 'invalid_payload')
})

test('POST /import merges a backup and returns the summary', async () => {
  const ctx = await setup()
  const backup = {
    format: 'promt-notes-backup',
    version: 1,
    revision: 0,
    updatedAt: CLOCK.toISOString(),
    exportedAt: CLOCK.toISOString(),
    copyright: '© R4Y DevTeam 2026',
    settings: DEFAULT_SETTINGS,
    notes: [{ title: 'Imported', body: 'From file', color: '#0091FF' }],
  }
  const response = await call(ctx.route('import'), 'POST', JSON.stringify({ mode: 'merge', backup }))
  assert.equal(response.status, 200)
  assert.equal(response.body.ok, true)
  assert.deepEqual(response.body.summary, { added: 1, updated: 0, skipped: 0, conflicts: 0, invalid: 0 })
  const state = await call(ctx.route('state'), 'GET')
  assert.equal(state.body.notes[0].title, 'Imported')
})

test('D01 forwards the storage-limit reason from StoreError', async () => {
  const home = await tempHome()
  const server = fakeServer()
  const store = {
    state: async () => ({ version: 1, revision: 0, updatedAt: CLOCK.toISOString(), settings: DEFAULT_SETTINGS, notes: [] }),
    save() {
      throw new StoreError('storage_limit', 400, { reason: 'notes' })
    },
    import() {
      throw new Error('not used')
    },
  }
  const dispose = registerRoutes(server, allowAll, store, () => {})
  const route = server.routes.get('exact:/api-promt-notes/save')
  const response = await call(route, 'POST', JSON.stringify({ baseRevision: 0, settings: DEFAULT_SETTINGS, notes: [] }))
  assert.equal(response.status, 400)
  assert.deepEqual(response.body, { ok: false, code: 'storage_limit', reason: 'notes' })
  dispose()
})

test('D6 oversized streamed bodies return 413 with connection close and teardown', async () => {
  const ctx = await setup()
  const payload = Buffer.alloc(26214401, 0x61)
  const req = Readable.from([payload])
  req.method = 'POST'
  req.headers = { 'content-type': 'application/json', 'x-promt-notes': '1' }
  let destroyed = 0
  req.destroy = () => {
    destroyed += 1
    return req
  }
  const res = mockResponse()
  await ctx.route('save').handler(req, res)
  assert.equal(res.statusCode, 413)
  assert.equal(res.headers.connection, 'close')
  assert.deepEqual(JSON.parse(res.body), { ok: false, code: 'payload_too_large' })
  assert.ok(destroyed >= 1, 'request stream was not torn down')
  ctx.dispose()
})
