#!/usr/bin/env node
// Static bundle check for dsh-promt-notes. No network, no dependencies.
import { execFileSync } from 'node:child_process'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const failures = []
const checks = []

function ok(label) {
  checks.push(label)
}

function fail(label, detail) {
  failures.push(`${label}: ${detail}`)
}

async function main() {
  const read = (relative) => fsp.readFile(path.join(ROOT, relative), 'utf8')
  const exists = async (relative) => {
    try {
      await fsp.access(path.join(ROOT, relative))
      return true
    } catch {
      return false
    }
  }

  const required = [
    'package.json',
    'index.mjs',
    'lib/store.mjs',
    'lib/http.mjs',
    'client.js',
    'assets/icon.svg',
    'locale/ru.json',
    'locale/en.json',
    'cordis.patch.yml',
    'README.md',
    'docs/DETAIL.md',
    'tests/store.test.mjs',
    'tests/http.test.mjs',
    'tests/manifest.test.mjs',
    'tests/client-load.test.mjs',
    'tests/client-behavior.test.mjs',
    'scripts/check-bundle.mjs',
  ]
  for (const file of required) {
    if (await exists(file)) ok(`file ${file}`)
    else fail('missing file', file)
  }

  for (const file of ['index.mjs', 'lib/store.mjs', 'lib/http.mjs', 'client.js']) {
    try {
      execFileSync(process.execPath, ['--check', path.join(ROOT, file)], { stdio: 'pipe' })
      ok(`node --check ${file}`)
    } catch (error) {
      fail(`node --check ${file}`, String(error.stderr || error.message).trim())
    }
  }

  let manifest
  try {
    manifest = JSON.parse(await read('package.json'))
  } catch (error) {
    fail('package.json', `invalid JSON: ${error.message}`)
    report()
    return
  }

  const expectManifest = (condition, label) => (condition ? ok(label) : fail('package.json', label))
  expectManifest(manifest.name === 'dsh-promt-notes', 'name is dsh-promt-notes')
  expectManifest(manifest.version === '1.0.2', 'version is 1.0.2')
  expectManifest(manifest.type === 'module', 'type module')
  expectManifest(manifest.main === './index.mjs', 'main is ./index.mjs')
  expectManifest(manifest.engines && manifest.engines.node === '>=22.13', 'engines.node >=22.13')
  expectManifest(!manifest.engines || manifest.engines.dsh === undefined, 'engines.dsh is not set')
  expectManifest(Boolean(manifest.exports && manifest.exports['.'] === './index.mjs'), 'exports["."]')
  expectManifest(Boolean(manifest.exports && manifest.exports['./client'] === './client.js'), 'exports["./client"]')
  expectManifest(Boolean(manifest.exports && manifest.exports['./icon'] === './assets/icon.svg'), 'exports["./icon"]')
  expectManifest(
    Boolean(manifest.dsh && manifest.dsh.bundle && manifest.dsh.bundle.patch === './cordis.patch.yml'),
    'dsh.bundle.patch',
  )
  expectManifest(Boolean(manifest.dsh && manifest.dsh.client), 'dsh.client')
  if (manifest.dsh && manifest.dsh.client) {
    expectManifest(manifest.dsh.client.platform === 'web', 'dsh.client.platform web')
    expectManifest(manifest.dsh.client.immediately === true, 'dsh.client.immediately true')
    expectManifest(
      Array.isArray(manifest.dsh.client.inject) &&
        manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-workspace') &&
        manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-locale'),
      'dsh.client.inject',
    )
  }

  for (const file of manifest.files || []) {
    if (await exists(file)) ok(`packaged ${file}`)
    else fail('packaged file missing', file)
  }

  const patch = await read('cordis.patch.yml')
  if (/insert:/.test(patch) && /id:\s*promt-notes/.test(patch) && /name:\s*'dsh-promt-notes'/.test(patch)) {
    ok('cordis.patch.yml insert')
  } else {
    fail('cordis.patch.yml', 'missing insert entry')
  }

  for (const locale of ['ru', 'en']) {
    try {
      const dict = JSON.parse(await read(`locale/${locale}.json`))
      if (dict.meta && dict.meta.title === 'Promt notes' && typeof dict.meta.description === 'string') {
        ok(`locale/${locale}.json meta`)
      } else {
        fail(`locale/${locale}.json`, 'meta.title/meta.description missing')
      }
    } catch (error) {
      fail(`locale/${locale}.json`, error.message)
    }
  }

  const client = await read('client.js')
  const clientChecks = [
    ['ModuleLoader bundle', /window\.__ModuleLoader__\.load\(\{/],
    ['bundle id', /id:\s*'dsh-promt-notes'/],
    ['factory', /factory:\s*function\s*\(require\)/],
    ['module shape', /module\.exports\s*=\s*\{\s*name:\s*name,\s*inject:\s*inject,\s*apply:\s*apply\s*\}/],
    ['main slot via inject', /slots\.inject\('main'/],
    ['sidebar slot', /slots\.inject\('sidebar\.panellist'/],
    ['settings slot', /slots\.inject\('settings\.section'/],
    ['styles', /setAttribute\('data-plugin', 'promt-notes'\)/],
    ['session draft', /whenDraftExists:\s*'replace'/],
    ['export md', /# ' \+ note\.title/],
  ]
  for (const [label, pattern] of clientChecks) {
    if (pattern.test(client)) ok(label)
    else fail('client.js', label)
  }
  if (client.length > 50000) ok('client.js size')
  else fail('client.js', 'suspiciously small')

  for (const [label, pattern] of [
    ['no dangerouslySetInnerHTML', /dangerouslySetInnerHTML/],
    ['no innerHTML assignment', /\.innerHTML\s*=/],
    ['no eval(', /\beval\s*\(/],
    ['no new Function', /new Function\s*\(/],
    ['no localStorage', /localStorage/],
    ['no sessionStorage', /sessionStorage/],
    ['no indexedDB', /indexedDB/],
    ['no document.cookie', /document\.cookie/],
  ]) {
    if (pattern.test(client)) fail('client.js', label)
    else ok(label)
  }

  const requires = new Set([...client.matchAll(/require\('([^']+)'\)/g)].map((match) => match[1]))
  const allowed = new Set(['react', 'react-dom', 'react/jsx-runtime', '@deepseek-ai/dsh-client-ui-primitives'])
  for (const id of requires) {
    if (allowed.has(id)) ok(`require ${id}`)
    else fail('client.js', `unexpected require(${JSON.stringify(id)})`)
  }

  const store = await read('lib/store.mjs')
  for (const [label, pattern] of [
    ['limit 5000 notes', /notes:\s*5000/],
    ['state byte limit', /stateBytes:\s*18 \* 1024 \* 1024/],
    ['backup byte limit', /backupBytes:\s*20 \* 1024 \* 1024/],
    ['atomic tmp write', /\.tmp\.\$\{process\.pid\}/],
    ['fsync', /\.sync\(\)/],
    ['corrupt quarantine', /\.corrupt-/],
    ['export filename', /export function exportFileName/],
    ['revision conflict', /revision_conflict/],
  ]) {
    if (pattern.test(store)) ok(label)
    else fail('lib/store.mjs', label)
  }

  for (const [label, pattern] of [
    ['D5 preview truncation', /previewBody\(note\.body\)/],
    ['A14 opening reset', /resetOpening\(\)/],
    ['D02 error categories', /importFailureCodes/],
    ['A28 settings diff', /settingsDiffRows/],
    ['D03 five-metric toast', /skipped: summary\.skipped/],
  ]) {
    if (pattern.test(client)) ok(label)
    else fail('client.js', label)
  }

  const http = await read('lib/http.mjs')
  for (const [label, pattern] of [
    ['D01 reason forwarding', /extra\.reason = body\.reason/],
    ['D6 connection close', /res\.setHeader\('Connection', 'close'\)/],
  ]) {
    if (pattern.test(http)) ok(label)
    else fail('lib/http.mjs', label)
  }
  for (const route of ['/api-promt-notes/state', '/api-promt-notes/save', '/api-promt-notes/import']) {
    if (http.includes(route)) ok(`route ${route}`)
    else fail('lib/http.mjs', `missing route ${route}`)
  }
  for (const header of ['x-promt-notes', 'application/json', 'payload_too_large']) {
    if (http.includes(header)) ok(`http ${header}`)
    else fail('lib/http.mjs', `missing ${header}`)
  }

  const readme = await read('README.md')
  for (const token of ['0.2.2-rc.5', 'DSH_HOME', '© R4Y DevTeam 2026']) {
    if (readme.includes(token)) ok(`README ${token}`)
    else fail('README.md', `missing ${token}`)
  }

  report()
}

function report() {
  for (const line of checks) console.log(`ok   ${line}`)
  if (failures.length > 0) {
    console.error('')
    for (const line of failures) console.error(`FAIL ${line}`)
    console.error(`\ncheck-bundle: ${failures.length} failure(s)`)
    process.exitCode = 1
    return
  }
  console.log(`\ncheck-bundle: ${checks.length} checks passed`)
}

main().catch((error) => {
  console.error(`check-bundle crashed: ${error && error.stack ? error.stack : error}`)
  process.exitCode = 1
})
