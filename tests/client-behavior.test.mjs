import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = await fsp.readFile(path.join(ROOT, 'client.js'), 'utf8')
const NOTE_ID = '11111111-1111-4111-8111-111111111111'

function loadClient() {
  let captured = null
  const sandbox = {
    window: {
      __ModuleLoader__: {
        load(options) {
          captured = options
        },
      },
    },
    console,
    setTimeout,
    clearTimeout,
    __PROMT_NOTES_TEST__: true,
  }
  vm.runInNewContext(SOURCE, sandbox, { filename: 'client.js' })
  assert.ok(captured, 'ModuleLoader.load was not called')
  const React = {
    createElement() {},
    useState() {},
    useEffect() {},
    useMemo() {},
    useRef() {},
    useCallback() {},
    useContext() {},
    createContext() {
      return {}
    },
    Fragment: {},
  }
  const ReactDOM = { createPortal() {} }
  const moduleExports = captured.factory((id) => {
    if (id === 'react') return React
    if (id === 'react-dom') return ReactDOM
    throw new Error(`unexpected require ${id}`)
  })
  assert.ok(moduleExports.__test, 'test surface is missing')
  return moduleExports.__test
}

const client = loadClient()
const t = (key) => key

function note(overrides = {}) {
  return {
    id: NOTE_ID,
    title: 'Alpha',
    body: 'Body',
    color: '#E5484D',
    createdAt: '2026-12-02T09:00:00.000Z',
    updatedAt: '2026-12-02T09:00:00.000Z',
    ...overrides,
  }
}

function backup(overrides = {}) {
  return {
    format: 'promt-notes-backup',
    version: 1,
    revision: 3,
    updatedAt: '2026-12-02T09:30:00.000Z',
    exportedAt: '2026-12-02T09:30:00.000Z',
    copyright: '© R4Y DevTeam 2026',
    settings: { viewMode: 'list', sortMode: 'title_asc', locale: 'en', exportFormat: 'txt' },
    notes: [note()],
    ...overrides,
  }
}

test('D5 preview truncates note bodies to the first 180 characters', () => {
  const long = 'x'.repeat(5000)
  assert.equal(client.PREVIEW_CHARS, 180)
  assert.equal(client.previewBody(long).length, 180)
  assert.equal(client.previewBody('short'), 'short')
  assert.equal(client.previewBody(null), '')
  assert.equal((SOURCE.match(/previewBody\(note\.body\)/g) || []).length, 2)
  assert.doesNotMatch(SOURCE, /pn-card-preview'\s*},\s*note\.body/)
  assert.doesNotMatch(SOURCE, /pn-row-preview'\s*},\s*note\.body/)
})

test('A28 settings diff reports all four settings and their changes', () => {
  const rows = client.settingsDiffRows(
    { viewMode: 'cards', sortMode: 'created_desc', locale: 'auto', exportFormat: 'md' },
    { viewMode: 'list', sortMode: 'title_asc', locale: 'en', exportFormat: 'txt' },
    t,
  )
  assert.deepEqual(Array.from(rows, (row) => row.key), ['viewMode', 'sortMode', 'locale', 'exportFormat'])
  assert.ok(rows.every((row) => row.changed))
  assert.deepEqual(Array.from(rows, (row) => row.after), ['view.list', 'sort.title_asc', 'locale.en', 'TXT'])
  assert.match(SOURCE, /h\(SettingsDiff, \{/)
  assert.match(SOURCE, /settingsDiffRows\(snapshot\.settings, backup\.settings, t\)/)
  assert.match(SOURCE, /import\.settingsMerge/)
  assert.match(SOURCE, /import\.settingsReplace/)
})

test('A28 preview applies file settings only in replace mode', () => {
  const current = [note()]
  const file = backup({ notes: [note({ id: '22222222-2222-4222-8222-222222222222', title: 'Beta', body: 'Second' })] })
  const merged = client.previewImport(current, { viewMode: 'cards', sortMode: 'created_desc', locale: 'auto', exportFormat: 'md' }, file, 'merge')
  const replaced = client.previewImport(current, { viewMode: 'cards', sortMode: 'created_desc', locale: 'auto', exportFormat: 'md' }, file, 'replace')
  assert.equal(merged.settings.viewMode, 'cards')
  assert.equal(merged.settings.exportFormat, 'md')
  assert.equal(replaced.settings.viewMode, 'list')
  assert.equal(replaced.settings.exportFormat, 'txt')
  assert.equal(merged.summary.added, 1)
  assert.equal(replaced.summary.added, 1)
})

test('D02 classifies import file problems by category', () => {
  assert.deepEqual(Array.from(client.validateBackupFile(null)), ['format'])
  assert.deepEqual(Array.from(client.validateBackupFile({ format: 'other' })), ['format', 'version', 'notes', 'settings'])
  assert.deepEqual(Array.from(client.validateBackupFile({ format: 'promt-notes-backup', version: 2, notes: [], settings: {} })), ['version'])
  assert.equal(client.validateBackupFile({ format: 'promt-notes-backup', version: 1, notes: [], settings: {} }), null)
  assert.deepEqual(Array.from(client.validateBackupFile({ format: 'promt-notes-backup', version: 1, notes: new Array(5001).fill({}), settings: {} })), ['notes'])

  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'unsupported_format' })), ['format'])
  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'unsupported_version' })), ['version'])
  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'invalid_json' })), ['json'])
  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'payload_too_large' })), ['size'])
  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'storage_limit', data: { reason: 'notes' } })), ['notes'])
  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'storage_limit', data: { reason: 'backup' } })), ['size'])
  assert.deepEqual(Array.from(client.importFailureCodes({ code: 'invalid_payload', data: { reason: 'backup' } })), ['size'])
  assert.deepEqual(Array.from(client.importFailureCodes(new Error('boom'))), ['generic'])
})

test('D03 import toast and UI use all five summary metrics', () => {
  for (const locale of ['ru', 'en']) {
    const message = client.MESSAGES[locale]['import.toast']
    for (const key of ['added', 'updated', 'skipped', 'conflicts', 'invalid']) {
      assert.ok(message.includes(`{${key}}`), `${locale} toast misses ${key}`)
    }
    assert.ok(client.MESSAGES[locale]['import.error.format'])
    assert.ok(client.MESSAGES[locale]['import.error.settings'])
    assert.ok(client.MESSAGES[locale]['import.error.storage'])
  }
  assert.match(SOURCE, /skipped: summary\.skipped/)
  assert.match(SOURCE, /conflicts: summary\.conflicts/)
  assert.match(SOURCE, /invalid: summary\.invalid/)
})

test('A14 the session button guard is reset on success, error and close', () => {
  const start = SOURCE.indexOf('function startSession()')
  const end = SOURCE.indexOf('function remove()', start)
  assert.ok(start > 0 && end > start, 'startSession block is missing')
  const block = SOURCE.slice(start, end)
  assert.match(block, /workspace\.startSession[\s\S]*resetOpening\(\)/)
  assert.match(block, /catch \(error\)[\s\S]*resetOpening\(\)/)
  assert.match(SOURCE, /function resetOpening\(\)[\s\S]*openingRef\.current = false/)
  assert.match(SOURCE, /function closeModal\(\)[\s\S]*resetOpening\(\)[\s\S]*props\.onClose\(\)/)
  assert.match(SOURCE, /\{ title: note\.title, className: 'pn-view', onClose: closeModal \}/)
  assert.match(SOURCE, /onClick: closeModal/)
})
