// Promt notes — file storage, schema, normalization and import algorithm.
// Only Node.js built-ins are used; the module is ESM and has no side effects
// until createStore() is called.

import { promises as fsp } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import crypto from 'node:crypto'

export const LIMITS = Object.freeze({
  title: 120,
  body: 100000,
  notes: 5000,
  backupBytes: 20 * 1024 * 1024,
  stateBytes: 18 * 1024 * 1024,
  requestBytes: 25 * 1024 * 1024,
})

export const DEFAULT_SETTINGS = Object.freeze({
  viewMode: 'cards',
  sortMode: 'created_desc',
  locale: 'auto',
  exportFormat: 'md',
})

export const DEFAULT_COLOR = '#6B7280'
export const COPYRIGHT = '© R4Y DevTeam 2026'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const COLOR_RE = /^#[0-9A-F]{6}$/
const CONTROL_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/gu

export class StoreError extends Error {
  constructor(code, status = 400, extra = undefined) {
    super(code)
    this.name = 'StoreError'
    this.code = code
    this.status = status
    this.extra = extra || {}
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function normalizeTitle(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_RE, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
}

export function normalizeBody(value) {
  if (typeof value !== 'string') return ''
  return value
    .replace(/\r\n?/g, '\n')
    .replace(CONTROL_RE, '')
    .trim()
}

export function titleKey(value) {
  if (typeof value !== 'string') return ''
  return value.normalize('NFKC').replace(/\s+/gu, ' ').trim().toLowerCase()
}

function parseColor(value) {
  if (value === undefined || value === null || value === '') return { color: DEFAULT_COLOR }
  if (typeof value !== 'string') return { error: 'color' }
  const color = value.trim().toUpperCase()
  if (!COLOR_RE.test(color)) return { error: 'color' }
  return { color }
}

function isoOr(value, fallback) {
  if (typeof value === 'string') {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }
  return fallback
}

function normalizeSettings(raw) {
  const source = isObject(raw) ? raw : {}
  return {
    viewMode: source.viewMode === 'list' ? 'list' : 'cards',
    sortMode:
      source.sortMode === 'updated_desc' || source.sortMode === 'title_asc'
        ? source.sortMode
        : 'created_desc',
    locale: source.locale === 'ru' || source.locale === 'en' ? source.locale : 'auto',
    exportFormat: source.exportFormat === 'txt' ? 'txt' : 'md',
  }
}

function sanitizeNote(raw, nowIso) {
  if (!isObject(raw)) return { error: 'note' }

  const title = normalizeTitle(raw.title)
  if (title.length === 0) return { error: 'title' }
  if (title.length > LIMITS.title) return { error: 'title_limit' }

  const body = normalizeBody(raw.body)
  if (body.length === 0) return { error: 'body' }
  if (body.length > LIMITS.body) return { error: 'body_limit' }

  const parsed = parseColor(raw.color)
  if (parsed.error) return { error: parsed.error }

  const id =
    typeof raw.id === 'string' && UUID_RE.test(raw.id) ? raw.id.toLowerCase() : crypto.randomUUID()
  const createdAt = isoOr(raw.createdAt, nowIso)
  const updatedAt = isoOr(raw.updatedAt, nowIso)

  return { note: { id, title, body, color: parsed.color, createdAt, updatedAt } }
}

function emptyState(nowIso) {
  return {
    version: 1,
    revision: 0,
    updatedAt: nowIso,
    settings: { ...DEFAULT_SETTINGS },
    notes: [],
  }
}

function cloneNote(note) {
  return {
    id: note.id,
    title: note.title,
    body: note.body,
    color: note.color,
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  }
}

function stateBytes(state) {
  return Buffer.byteLength(`${JSON.stringify(state, null, 2)}\n`, 'utf8')
}

function assertStateLimits(state) {
  if (state.notes.length > LIMITS.notes) {
    throw new StoreError('storage_limit', 400, { reason: 'notes' })
  }
  if (stateBytes(state) > LIMITS.stateBytes) {
    throw new StoreError('storage_limit', 400, { reason: 'state' })
  }
}

function validateStoredState(raw, nowIso) {
  if (!isObject(raw)) throw new StoreError('invalid_state', 500)
  if (raw.version !== 1) {
    if (Number.isInteger(raw.version) && raw.version > 1) {
      throw new StoreError('unsupported_version', 500)
    }
    throw new StoreError('invalid_state', 500)
  }
  if (!Number.isInteger(raw.revision) || raw.revision < 0) {
    throw new StoreError('invalid_state', 500)
  }
  if (!isObject(raw.settings) || !Array.isArray(raw.notes)) {
    throw new StoreError('invalid_state', 500)
  }
  if (raw.notes.length > LIMITS.notes) throw new StoreError('invalid_state', 500)

  const ids = new Set()
  const notes = []
  for (const rawNote of raw.notes) {
    const result = sanitizeNote(rawNote, nowIso)
    if (result.error || ids.has(result.note.id)) throw new StoreError('invalid_state', 500)
    ids.add(result.note.id)
    notes.push(result.note)
  }

  return {
    version: 1,
    revision: raw.revision,
    updatedAt: isoOr(raw.updatedAt, nowIso),
    settings: normalizeSettings(raw.settings),
    notes,
  }
}

function validateBackup(backup) {
  if (!isObject(backup)) throw new StoreError('invalid_payload', 400)
  if (backup.format !== 'promt-notes-backup') {
    throw new StoreError('unsupported_format', 400)
  }
  if (backup.version !== 1) throw new StoreError('unsupported_version', 400)
  if (!Array.isArray(backup.notes) || !isObject(backup.settings)) {
    throw new StoreError('invalid_payload', 400)
  }
  if (backup.notes.length > LIMITS.notes) throw new StoreError('storage_limit', 400)
  let raw
  try {
    raw = JSON.stringify(backup)
  } catch {
    throw new StoreError('invalid_payload', 400)
  }
  if (Buffer.byteLength(raw, 'utf8') > LIMITS.backupBytes) {
    throw new StoreError('invalid_payload', 400, { reason: 'backup' })
  }
  return backup
}

function identity(a, b) {
  return a.title === b.title && a.body === b.body && a.color === b.color
}

function addToKeyIndex(index, note) {
  const key = titleKey(note.title)
  let bucket = index.get(key)
  if (!bucket) {
    bucket = new Set()
    index.set(key, bucket)
  }
  bucket.add(note)
}

function removeFromKeyIndex(index, note) {
  const key = titleKey(note.title)
  const bucket = index.get(key)
  if (!bucket) return
  bucket.delete(note)
  if (bucket.size === 0) index.delete(key)
}

/**
 * Import a validated backup into a state. Returns the next state and summary;
 * never mutates the input state.
 */
export function importIntoState(current, backup, mode, nowIso) {
  if (mode !== 'replace' && mode !== 'merge') throw new StoreError('invalid_payload', 400)
  validateBackup(backup)

  const previous = current.notes.map(cloneNote)
  const previousById = new Map(previous.map((note) => [note.id, note]))
  const summary = { added: 0, updated: 0, skipped: 0, conflicts: 0, invalid: 0 }

  const seenIds = new Set()
  const seenKeys = new Map()
  const valid = []

  for (const rawNote of backup.notes) {
    const result = sanitizeNote(rawNote, nowIso)
    if (result.error) {
      summary.invalid += 1
      continue
    }
    const record = result.note
    if (seenIds.has(record.id)) {
      summary.invalid += 1
      continue
    }
    const key = titleKey(record.title)
    const first = seenKeys.get(key)
    if (first) {
      seenIds.add(record.id)
      if (identity(first, record)) summary.skipped += 1
      else summary.conflicts += 1
      continue
    }
    seenIds.add(record.id)
    seenKeys.set(key, record)
    valid.push(record)
  }

  if (mode === 'replace') {
    const notes = valid.map(cloneNote)
    for (const record of valid) {
      const previousNote = previousById.get(record.id)
      if (previousNote) {
        if (identity(previousNote, record)) summary.skipped += 1
        else summary.updated += 1
      } else {
        summary.added += 1
      }
    }
    const next = {
      version: 1,
      revision: current.revision + 1,
      updatedAt: nowIso,
      settings: normalizeSettings(backup.settings),
      notes,
    }
    assertStateLimits(next)
    return { state: next, summary }
  }

  const notes = previous.map(cloneNote)
  const byId = new Map(notes.map((note) => [note.id, note]))
  const byKey = new Map()
  for (const note of notes) addToKeyIndex(byKey, note)
  const used = new Set()

  for (const record of valid) {
    let target = null
    const byIdTarget = byId.get(record.id)
    if (byIdTarget) {
      target = byIdTarget
    } else {
      const candidates = byKey.get(titleKey(record.title))
      if (candidates && candidates.size === 1) {
        target = candidates.values().next().value
      } else if (candidates && candidates.size > 1) {
        const exact = [...candidates].find(
          (candidate) => candidate.title === record.title && candidate.body === record.body,
        )
        if (exact) {
          if (used.has(exact.id)) {
            summary.invalid += 1
          } else {
            used.add(exact.id)
            summary.skipped += 1
          }
        } else {
          summary.conflicts += 1
        }
        continue
      }
    }

    if (target) {
      if (used.has(target.id)) {
        summary.invalid += 1
        continue
      }
      used.add(target.id)
      if (identity(target, record)) {
        summary.skipped += 1
        continue
      }
      removeFromKeyIndex(byKey, target)
      target.title = record.title
      target.body = record.body
      target.color = record.color
      target.updatedAt = record.updatedAt
      addToKeyIndex(byKey, target)
      summary.updated += 1
      continue
    }

    let id = record.id
    if (byId.has(id) || used.has(id)) id = crypto.randomUUID()
    const note = { ...cloneNote(record), id }
    notes.push(note)
    byId.set(id, note)
    addToKeyIndex(byKey, note)
    summary.added += 1
  }

  const settings = mode === 'replace'
    ? normalizeSettings(backup.settings)
    : normalizeSettings(current.settings)

  const next = {
    version: 1,
    revision: current.revision + 1,
    updatedAt: nowIso,
    settings,
    notes,
  }
  assertStateLimits(next)
  return { state: next, summary }
}

function dateStamp(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/**
 * Export filename for a single note (REQUIREMENTS §6): the title is limited to
 * 80 characters, whitespace becomes "_" and forbidden filename characters
 * become "-". The local date is appended; empty titles fall back to "promt".
 */
export function exportFileName(title, date, format = 'md') {
  let slug = normalizeTitle(title)
    .replace(/[\\/:*?"<>|\u0000-\u001F\u007F]/g, '-')
    .replace(/\s+/g, '_')
    .slice(0, 80)
  if (!slug) slug = 'promt'
  return `${slug}_${dateStamp(date)}.${format === 'txt' ? 'txt' : 'md'}`
}

export function backupFileName(date) {
  const pad = (value) => String(value).padStart(2, '0')
  return `promt-notes-backup_${dateStamp(date)}_${pad(date.getHours())}-${pad(date.getMinutes())}.json`
}

export function makeBackup(state, nowIso) {
  const notes = state.notes
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map(cloneNote)
  return {
    format: 'promt-notes-backup',
    version: 1,
    revision: state.revision,
    updatedAt: state.updatedAt,
    exportedAt: nowIso,
    copyright: COPYRIGHT,
    settings: { ...state.settings },
    notes,
  }
}

async function fsyncDirectory(directory) {
  let handle
  try {
    handle = await fsp.open(directory, 'r')
    await handle.sync()
  } catch {
    // Directory fsync is not supported by every platform/FS; the file rename is
    // still atomic within the directory.
  } finally {
    if (handle) await handle.close().catch(() => {})
  }
}

async function writeDurable(target, text, tmpPrefix) {
  const directory = path.dirname(target)
  const tmp = path.join(
    directory,
    `${tmpPrefix}.${process.pid}.${crypto.randomUUID()}.tmp`,
  )
  let handle
  try {
    handle = await fsp.open(tmp, 'wx', 0o600)
    await handle.writeFile(text, 'utf8')
    await handle.sync()
    await handle.close()
    handle = undefined
    await fsp.rename(tmp, target)
  } catch (error) {
    if (handle) await handle.close().catch(() => {})
    await fsp.unlink(tmp).catch(() => {})
    throw error
  }
}

export function createStore(options = {}) {
  const log = options.log || (() => {})
  const clock = typeof options.clock === 'function' ? options.clock : () => new Date()
  const env = options.env || process.env
  const home =
    options.home ||
    (typeof env.DSH_HOME === 'string' && env.DSH_HOME.trim()) ||
    path.join(os.homedir(), '.dsh')
  const directory = path.join(home, 'promt-notes')
  const dataFile = path.join(directory, 'data.json')
  const backupFile = `${dataFile}.bak`

  let current = null
  let loaded = false
  let recovered = false
  let loadPromise = null
  let queue = Promise.resolve()

  const nowIso = () => clock().toISOString()

  function encode(state) {
    return `${JSON.stringify(state, null, 2)}\n`
  }

  async function ensureDirectory() {
    await fsp.mkdir(directory, { recursive: true, mode: 0o700 })
    await fsp.chmod(directory, 0o700).catch(() => {})
  }

  async function readText(file) {
    try {
      return await fsp.readFile(file, 'utf8')
    } catch (error) {
      if (error && error.code === 'ENOENT') return null
      throw error
    }
  }

  async function quarantine(file) {
    const stamp = nowIso().replace(/[:.]/g, '-')
    let target = `${file}.corrupt-${stamp}`
    let counter = 1
    for (;;) {
      try {
        await fsp.access(target)
        counter += 1
        target = `${file}.corrupt-${stamp}-${counter}`
      } catch {
        break
      }
    }
    await fsp.rename(file, target)
    log('promt-notes: damaged data file preserved as %s', path.basename(target))
  }

  async function writeState(state, { skipBackup = false } = {}) {
    assertStateLimits(state)
    const text = encode(state)
    await ensureDirectory()

    const tmp = path.join(
      directory,
      `data.json.tmp.${process.pid}.${crypto.randomUUID()}`,
    )
    let handle
    try {
      handle = await fsp.open(tmp, 'wx', 0o600)
      await handle.writeFile(text, 'utf8')
      await handle.sync()
      await handle.close()
      handle = undefined

      if (!skipBackup) {
        const previousText = await readText(dataFile)
        if (previousText !== null) {
          try {
            JSON.parse(previousText)
            await writeDurable(backupFile, previousText, 'data.json.bak')
          } catch {
            // The current file is not valid JSON; the loader will move it to
            // .corrupt-* on its own. Never replace .bak with damaged bytes.
          }
        }
      }

      await fsp.rename(tmp, dataFile)
      await fsyncDirectory(directory)
    } catch (error) {
      if (handle) await handle.close().catch(() => {})
      await fsp.unlink(tmp).catch(() => {})
      throw error instanceof StoreError
        ? error
        : new StoreError('storage_error', 500)
    }
  }

  async function loadUnlocked() {
    if (loaded) return current
    await ensureDirectory()
    await cleanupTemps()

    const now = nowIso()
    let primaryText = null
    let primaryInvalid = false
    let primaryParsed = null

    try {
      primaryText = await readText(dataFile)
      if (primaryText !== null) {
        try {
          primaryParsed = JSON.parse(primaryText)
        } catch {
          primaryInvalid = true
        }
      }
    } catch {
      primaryInvalid = primaryText !== null
    }

    if (primaryParsed !== null) {
      try {
        current = validateStoredState(primaryParsed, now)
        loaded = true
        recovered = false
        return current
      } catch (error) {
        if (error instanceof StoreError && error.code === 'unsupported_version') {
          // A newer schema is not damaged data: keep every byte and refuse to
          // write over it. The UI reports the error and blocks saving.
          throw error
        }
        primaryInvalid = true
      }
    }

    const hasPrimary = primaryText !== null
    const bakText = await readText(backupFile)
    let bakState = null
    if (bakText !== null) {
      try {
        bakState = validateStoredState(JSON.parse(bakText), now)
      } catch {
        bakState = null
      }
    }

    if (bakState) {
      recovered = true
      if (hasPrimary) await quarantine(dataFile)
      current = bakState
      loaded = true
      await writeState(current, { skipBackup: true })
      return current
    }

    if (hasPrimary || primaryInvalid) {
      recovered = true
      await quarantine(dataFile)
    }

    current = emptyState(now)
    loaded = true
    await writeState(current, { skipBackup: true })
    return current
  }

  function ensureLoaded() {
    if (loaded) return Promise.resolve(current)
    if (!loadPromise) {
      loadPromise = loadUnlocked().catch((error) => {
        loadPromise = null
        throw error
      })
    }
    return loadPromise
  }

  async function cleanupTemps() {
    try {
      const entries = await fsp.readdir(directory)
      await Promise.all(
        entries
          .filter((name) => /^data\.json(?:\.bak)?\.tmp\./.test(name))
          .map((name) => fsp.unlink(path.join(directory, name)).catch(() => {})),
      )
    } catch {
      // Nothing to clean up on a first run or an unreadable directory.
    }
  }

  function enqueue(work) {
    const run = queue.then(work, work)
    queue = run.then(
      () => undefined,
      () => undefined,
    )
    return run
  }

  async function getState() {
    const state = await ensureLoaded()
    return {
      version: 1,
      revision: state.revision,
      updatedAt: state.updatedAt,
      settings: { ...state.settings },
      notes: state.notes.map(cloneNote),
      recovered,
    }
  }

  async function save(payload) {
    if (!isObject(payload)) throw new StoreError('invalid_payload', 400)
    const { baseRevision, settings, notes } = payload
    if (!Number.isInteger(baseRevision) || baseRevision < 0) {
      throw new StoreError('invalid_payload', 400)
    }
    if (!isObject(settings) || !Array.isArray(notes)) {
      throw new StoreError('invalid_payload', 400)
    }

    return enqueue(async () => {
      const state = await ensureLoaded()
      if (baseRevision !== state.revision) {
        throw new StoreError('revision_conflict', 409, {
          revision: state.revision,
          updatedAt: state.updatedAt,
        })
      }
      if (notes.length > LIMITS.notes) {
        throw new StoreError('storage_limit', 400, { reason: 'notes' })
      }

      const now = nowIso()
      const existing = new Map(state.notes.map((note) => [note.id, note]))
      const seen = new Set()
      const nextNotes = []

      for (const rawNote of notes) {
        const result = sanitizeNote(rawNote, now)
        if (result.error) throw new StoreError('invalid_payload', 400)
        const note = result.note
        if (seen.has(note.id)) throw new StoreError('invalid_payload', 400)
        seen.add(note.id)
        const previous = existing.get(note.id)
        if (previous) note.createdAt = previous.createdAt
        nextNotes.push(note)
      }

      const next = {
        version: 1,
        revision: state.revision + 1,
        updatedAt: now,
        settings: normalizeSettings(settings),
        notes: nextNotes,
      }
      assertStateLimits(next)
      await writeState(next)
      current = next
      loaded = true
      return { revision: next.revision, updatedAt: next.updatedAt }
    })
  }

  async function importBackup({ mode, backup } = {}) {
    if (mode !== 'replace' && mode !== 'merge') {
      throw new StoreError('invalid_payload', 400)
    }
    return enqueue(async () => {
      const state = await ensureLoaded()
      const now = nowIso()
      const result = importIntoState(state, backup, mode, now)
      await writeState(result.state)
      current = result.state
      loaded = true
      return {
        revision: result.state.revision,
        updatedAt: result.state.updatedAt,
        summary: result.summary,
      }
    })
  }

  async function exportBackup() {
    const state = await ensureLoaded()
    return makeBackup(state, nowIso())
  }

  async function flush() {
    return queue
  }

  return {
    limits: LIMITS,
    state: getState,
    save,
    import: importBackup,
    exportBackup,
    flush,
    // Test/ops helpers.
    path: dataFile,
    directory,
  }
}
