import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fsp } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  LIMITS,
  DEFAULT_SETTINGS,
  StoreError,
  createStore,
  exportFileName,
  backupFileName,
  importIntoState,
  makeBackup,
  normalizeTitle,
  normalizeBody,
  titleKey,
} from '../lib/store.mjs'

const CLOCK = new Date('2026-12-02T10:00:00.000Z')
const clock = () => new Date(CLOCK.getTime())
const ID = {
  a: '11111111-1111-4111-8111-111111111111',
  b: '22222222-2222-4222-8222-222222222222',
  c: '33333333-3333-4333-8333-333333333333',
  d: '44444444-4444-4444-8444-444444444444',
  e: '55555555-5555-4555-8555-555555555555',
}

async function tempHome() {
  return fsp.mkdtemp(path.join(os.tmpdir(), 'promt-notes-test-'))
}

function note(overrides = {}) {
  return {
    title: 'Alpha',
    body: 'Alpha body',
    color: '#E5484D',
    ...overrides,
  }
}

function backup(overrides = {}) {
  return {
    format: 'promt-notes-backup',
    version: 1,
    revision: 1,
    updatedAt: CLOCK.toISOString(),
    exportedAt: CLOCK.toISOString(),
    copyright: '© R4Y DevTeam 2026',
    settings: { ...DEFAULT_SETTINGS },
    notes: [],
    ...overrides,
  }
}

async function rejected(promise, code, status) {
  try {
    await promise
    assert.fail(`expected rejection ${code}`)
  } catch (error) {
    assert.ok(error instanceof StoreError, `expected StoreError, got ${error}`)
    assert.equal(error.code, code)
    if (status !== undefined) assert.equal(error.status, status)
    return error
  }
}

test('initial state is empty and revisions advance only on writes', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  let state = await store.state()
  assert.equal(state.version, 1)
  assert.equal(state.revision, 0)
  assert.deepEqual(state.settings, DEFAULT_SETTINGS)
  assert.deepEqual(state.notes, [])

  const saved = await store.save({
    baseRevision: 0,
    settings: DEFAULT_SETTINGS,
    notes: [note({ id: ID.a, title: '  Первый   промт ', body: '  Текст\r\nпромта  ', color: '#e5484d' })],
  })
  assert.equal(saved.revision, 1)
  state = await store.state()
  assert.equal(state.notes.length, 1)
  assert.equal(state.notes[0].title, 'Первый промт')
  assert.equal(state.notes[0].body, 'Текст\nпромта')
  assert.equal(state.notes[0].color, '#E5484D')
  assert.equal(state.notes[0].createdAt, CLOCK.toISOString())
})

test('save validates payload, preserves createdAt and rejects a stale revision', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  await store.save({ baseRevision: 0, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a })] })

  const first = (await store.state()).notes[0]
  await store.save({
    baseRevision: 1,
    settings: { ...DEFAULT_SETTINGS, viewMode: 'list' },
    notes: [note({ id: ID.a, title: 'Alpha edited', createdAt: '2000-01-01T00:00:00.000Z' })],
  })
  const state = await store.state()
  assert.equal(state.revision, 2)
  assert.equal(state.notes[0].createdAt, first.createdAt)
  assert.equal(state.settings.viewMode, 'list')

  const conflict = await rejected(
    store.save({ baseRevision: 1, settings: DEFAULT_SETTINGS, notes: [] }),
    'revision_conflict',
    409,
  )
  assert.equal(conflict.extra.revision, 2)

  await rejected(store.save({ baseRevision: 2, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a, title: '' })] }), 'invalid_payload', 400)
  await rejected(store.save({ baseRevision: 2, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a, title: 'x'.repeat(LIMITS.title + 1) })] }), 'invalid_payload', 400)
  await rejected(store.save({ baseRevision: 2, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a, color: 'red' })] }), 'invalid_payload', 400)
  await rejected(store.save({ baseRevision: 2, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a }), note({ id: ID.a })] }), 'invalid_payload', 400)
})

test('state survives a new store instance and revision 0 reads the same data', async () => {
  const home = await tempHome()
  const first = createStore({ home, clock, env: {} })
  await first.save({ baseRevision: 0, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a })] })
  await first.flush()

  const second = createStore({ home, clock, env: {} })
  const state = await second.state()
  assert.equal(state.revision, 1)
  assert.equal(state.notes[0].title, 'Alpha')
  assert.equal(state.recovered, false)
})

test('corrupt data.json is quarantined and restored from data.json.bak', async () => {
  const home = await tempHome()
  const first = createStore({ home, clock, env: {} })
  await first.save({ baseRevision: 0, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a })] })
  await first.flush()
  await fsp.writeFile(first.path, '{ not json', 'utf8')

  const second = createStore({ home, clock, env: {} })
  const state = await second.state()
  assert.equal(state.recovered, true)
  assert.equal(state.revision, 0) // the .bak holds the previous (empty) generation
  const entries = await fsp.readdir(second.directory)
  assert.ok(entries.some((name) => name.startsWith('data.json.corrupt-')))
})

test('import merge deduplicates, updates by id, skips identical and never creates conflicts', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  await store.save({
    baseRevision: 0,
    settings: DEFAULT_SETTINGS,
    notes: [
      note({ id: ID.a, title: 'Alpha', body: 'A body' }),
      note({ id: ID.b, title: 'Beta', body: 'B body', color: '#0091FF' }),
    ],
  })

  const file = backup({
    settings: { ...DEFAULT_SETTINGS, viewMode: 'list' },
    notes: [
      note({ id: ID.a, title: 'Alpha', body: 'A edited', updatedAt: '2026-12-03T00:00:00.000Z' }),
      note({ id: ID.b, title: 'Beta', body: 'B body', color: '#0091FF', updatedAt: '2026-12-03T00:00:00.000Z' }),
      note({ id: ID.d, title: 'Delta', body: 'D body' }),
      note({ id: ID.d, title: 'Delta', body: 'D body' }),
      note({ id: ID.e, title: 'delta', body: 'D other' }),
      note({ id: '', title: '', body: 'broken' }),
    ],
  })
  const result = await store.import({ mode: 'merge', backup: file })
  assert.deepEqual(result.summary, { added: 1, updated: 1, skipped: 1, conflicts: 1, invalid: 2 })
  const state = await store.state()
  assert.equal(state.settings.viewMode, 'cards') // merge keeps local settings
  const byId = new Map(state.notes.map((entry) => [entry.id, entry]))
  assert.equal(byId.get(ID.a).body, 'A edited')
  assert.equal(byId.get(ID.a).title, 'Alpha')
  assert.equal(byId.get(ID.a).createdAt, CLOCK.toISOString())
  assert.equal(byId.get(ID.b).updatedAt, CLOCK.toISOString())
  assert.equal(byId.get(ID.d).title, 'Delta')
  assert.equal([...byId.values()].filter((entry) => entry.title === 'Delta').length, 1)
})

test('ambiguous title keys skip an exact match and count other records as conflicts', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  await store.save({
    baseRevision: 0,
    settings: DEFAULT_SETTINGS,
    notes: [
      note({ id: ID.a, title: 'Дубликат', body: 'First' }),
      note({ id: ID.b, title: 'Дубликат', body: 'Second' }),
    ],
  })

  let result = await store.import({
    mode: 'merge',
    backup: backup({ notes: [note({ id: ID.c, title: 'Дубликат', body: 'First' })] }),
  })
  assert.deepEqual(result.summary, { added: 0, updated: 0, skipped: 1, conflicts: 0, invalid: 0 })

  result = await store.import({
    mode: 'merge',
    backup: backup({ notes: [note({ id: ID.c, title: 'Дубликат', body: 'Third' })] }),
  })
  assert.deepEqual(result.summary, { added: 0, updated: 0, skipped: 0, conflicts: 1, invalid: 0 })
  const state = await store.state()
  assert.equal(state.notes.length, 2)
})

test('replace rewrites settings and the whole note set', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  await store.save({
    baseRevision: 0,
    settings: DEFAULT_SETTINGS,
    notes: [note({ id: ID.a, title: 'Alpha', body: 'A body' }), note({ id: ID.b, title: 'Beta', body: 'B body' })],
  })

  const result = await store.import({
    mode: 'replace',
    backup: backup({
      settings: { ...DEFAULT_SETTINGS, viewMode: 'list', sortMode: 'title_asc', exportFormat: 'txt' },
      notes: [note({ id: ID.a, title: 'Alpha', body: 'A body' }), note({ id: ID.c, title: 'Gamma', body: 'C body' })],
    }),
  })
  assert.deepEqual(result.summary, { added: 1, updated: 0, skipped: 1, conflicts: 0, invalid: 0 })
  const state = await store.state()
  assert.deepEqual(
    state.notes.map((entry) => entry.id).sort(),
    [ID.a, ID.c],
  )
  assert.equal(state.settings.viewMode, 'list')
  assert.equal(state.settings.sortMode, 'title_asc')
  assert.equal(state.settings.exportFormat, 'txt')
})

test('backup envelope is validated and makeBackup sorts by createdAt descending', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  await store.save({
    baseRevision: 0,
    settings: DEFAULT_SETTINGS,
    notes: [
      note({ id: ID.a, title: 'Old', createdAt: '2026-01-01T00:00:00.000Z' }),
      note({ id: ID.b, title: 'New', createdAt: '2026-02-01T00:00:00.000Z' }),
    ],
  })
  const state = await store.state()
  const file = makeBackup(state, CLOCK.toISOString())
  assert.equal(file.format, 'promt-notes-backup')
  assert.equal(file.version, 1)
  assert.equal(file.copyright, '© R4Y DevTeam 2026')
  assert.equal(file.notes[0].title, 'New')

  await rejected(store.import({ mode: 'merge', backup: { ...file, format: 'other' } }), 'unsupported_format', 400)
  await rejected(store.import({ mode: 'merge', backup: { ...file, version: 2 } }), 'unsupported_version', 400)
  await rejected(store.import({ mode: 'merge', backup: { ...file, notes: new Array(LIMITS.notes + 1).fill(note()) } }), 'storage_limit', 400)
  const duplicate = await store.import({ mode: 'merge', backup: { ...file, notes: [file.notes[0], file.notes[0]] } })
  assert.equal(duplicate.summary.invalid, 1)
  assert.equal(duplicate.summary.added + duplicate.summary.updated, 0)
})

test('normalization and export filenames follow the documented rules', () => {
  assert.equal(normalizeTitle('  Один\n\nвторой\tтретий  '), 'Один второй третий')
  assert.equal(normalizeBody('  строка 1\r\nстрока 2\rстрока 3  '), 'строка 1\nстрока 2\nстрока 3')
  assert.equal(titleKey('  Ｐｒｏｍｔ   Notes '), 'promt notes')
  assert.equal(titleKey('ЁЖИК'), 'ёжик')

  const date = new Date(2026, 11, 2, 15, 4, 5)
  assert.equal(exportFileName('Мой промт', date, 'md'), 'Мой_промт_2026-12-02.md')
  assert.equal(exportFileName('a/b:c', date, 'txt'), 'a-b-c_2026-12-02.txt')
  assert.equal(exportFileName('   ', date, 'md'), 'promt_2026-12-02.md')
  assert.equal(exportFileName('x'.repeat(100), date, 'md'), `${'x'.repeat(80)}_2026-12-02.md`)
  assert.equal(backupFileName(date), 'promt-notes-backup_2026-12-02_15-04.json')
})

test('merge into an existing state reports a zero-revision conflict only for unknown ids', async () => {
  const home = await tempHome()
  const store = createStore({ home, clock, env: {} })
  await store.save({ baseRevision: 0, settings: DEFAULT_SETTINGS, notes: [note({ id: ID.a })] })
  const file = makeBackup(await store.state(), CLOCK.toISOString())
  const result = await store.import({ mode: 'merge', backup: file })
  assert.deepEqual(result.summary, { added: 0, updated: 0, skipped: 1, conflicts: 0, invalid: 0 })
})
