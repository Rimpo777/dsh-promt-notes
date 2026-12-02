import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = (relative) => fsp.readFile(path.join(ROOT, relative), 'utf8')
const exists = async (relative) => {
  try {
    await fsp.access(path.join(ROOT, relative))
    return true
  } catch {
    return false
  }
}

test('package.json describes a DSH web plugin without an engines.dsh pin', async () => {
  const manifest = JSON.parse(await read('package.json'))
  assert.equal(manifest.name, 'dsh-promt-notes')
  assert.equal(manifest.version, '1.0.2')
  assert.equal(manifest.private, true)
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.main, './index.mjs')
  assert.equal(manifest.exports['.'], './index.mjs')
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.exports['./icon'], './assets/icon.svg')
  assert.equal(manifest.engines.node, '>=22.13')
  assert.equal(manifest.engines.dsh, undefined)
  assert.deepEqual(manifest.dsh.bundle, { patch: './cordis.patch.yml' })
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  assert.deepEqual(manifest.dsh.client.inject, [
    '@deepseek-ai/dsh-client-ui-workspace',
    '@deepseek-ai/dsh-client-locale',
  ])
  for (const file of manifest.files) {
    assert.equal(await exists(file), true, `missing packaged file ${file}`)
  }
})

test('cordis patch inserts exactly the promt-notes plugin', async () => {
  const patch = await read('cordis.patch.yml')
  assert.match(patch, /insert:/)
  assert.match(patch, /id:\s*promt-notes/)
  assert.match(patch, /name:\s*'dsh-promt-notes'/)
})

test('host entry exports the Cordis plugin shape and registers routes through inject', async () => {
  const plugin = await import('../index.mjs')
  assert.equal(plugin.name, 'promt-notes')
  assert.deepEqual(plugin.inject, [])
  assert.equal(typeof plugin.apply, 'function')
  const source = await read('index.mjs')
  assert.match(source, /ctx\.inject\(\['webServer', 'connection'\]/)
  assert.match(source, /webCtx\.effect\(\s*\(\)\s*=>\s*registerRoutes\(/)
  assert.doesNotMatch(source, /createServer\(/)
})

test('client bundle is a single ModuleLoader bundle with safe rendering', async () => {
  const client = await read('client.js')
  assert.match(client, /window\.__ModuleLoader__\.load\(\{/)
  assert.match(client, /id:\s*'dsh-promt-notes'/)
  assert.match(client, /factory:\s*function\s*\(require\)/)
  assert.match(client, /module\.exports\s*=\s*\{\s*name:\s*name,\s*inject:\s*inject,\s*apply:\s*apply\s*\}/)
  assert.match(client, /setAttribute\('data-plugin', 'promt-notes'\)/)
  assert.match(client, /setAttribute\('data-plugin-css', 'promt-notes'\)/)
  assert.match(client, /sidebar\.panellist/)
  assert.match(client, /settings\.section/)
  assert.match(client, /startSession\(/)
  assert.match(client, /whenDraftExists:\s*'replace'/)
  assert.doesNotMatch(client, /dangerouslySetInnerHTML/)
  assert.doesNotMatch(client, /\.innerHTML\s*=/)
  assert.doesNotMatch(client, /eval\s*\(/)
  assert.doesNotMatch(client, /new Function\s*\(/)
  assert.doesNotMatch(client, /localStorage|sessionStorage|indexedDB|document\.cookie/)
  assert.doesNotMatch(client, /https?:\/\/(?!127\.0\.0\.1|localhost)/)
})

test('locale bundles and icon are present and parseable', async () => {
  for (const locale of ['ru', 'en']) {
    const dict = JSON.parse(await read(`locale/${locale}.json`))
    assert.equal(typeof dict.meta, 'object')
    assert.equal(dict.meta.title, 'Promt notes')
    assert.ok(dict.meta.description.length > 20)
  }
  const icon = await read('assets/icon.svg')
  assert.match(icon, /^<svg[\s>]/)
  assert.match(icon, /viewBox="0 0 \d+ \d+"/)
})

test('README and implementation notes exist and mention compatibility', async () => {
  const readme = await read('README.md')
  assert.match(readme, /0\.2\.2-rc\.5/)
  assert.match(readme, /© R4Y DevTeam 2026/)
  assert.match(readme, /DSH_HOME/)
  const detail = await read('docs/DETAIL.md')
  assert.match(detail, /promt-notes/)
})
