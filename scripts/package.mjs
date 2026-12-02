#!/usr/bin/env node
// Reproducible portable bundle builder for dsh-promt-notes.
// No npm dependencies: Node.js built-ins only, minimal POSIX tar writer + gzip.
import { createHash } from 'node:crypto'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import zlib from 'node:zlib'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIST = path.join(ROOT, 'dist')

// Runtime files, verification helpers, and docs. Tests are included because
// scripts/check-bundle.mjs verifies their presence; they contain no user data.
const FILES = [
  'package.json',
  'index.mjs',
  'client.js',
  'cordis.patch.yml',
  'README.md',
  'INSTALL.md',
  'LICENSE',
  'lib/store.mjs',
  'lib/http.mjs',
  'locale/ru.json',
  'locale/en.json',
  'assets/icon.svg',
  'scripts/check-bundle.mjs',
  'tests/store.test.mjs',
  'tests/http.test.mjs',
  'tests/manifest.test.mjs',
  'tests/client-load.test.mjs',
  'tests/client-behavior.test.mjs',
  'tests/index.js',
  'docs/ARCHITECTURE.md',
  'docs/DETAIL.md',
  'docs/REQUIREMENTS.md',
  'docs/UI-SPEC.md',
]

// Machine-specific paths in committed docs are replaced in the portable copy.
const PATH_REPLACEMENTS = [
  [/\/home\/[^/\s]+\/work\/promt-notes/g, '<project-dir>'],
  [/\/home\/[^/\s]+\/\.dsh/g, '$DSH_HOME'],
  [/\/home\/[^/\s]+/g, '$HOME'],
  [/\/Users\/[^/\s]+\/work\/promt-notes/g, '<project-dir>'],
  [/\/Users\/[^/\s]+/g, '$HOME'],
  [/\/usr\/lib\/node_modules\/@deepseek-ai\/dsh/g, '<dsh-install-dir>'],
]

const ABSOLUTE_PATTERNS = [
  [/\/home\/[^/\s]+/, 'absolute /home path'],
  [/\/Users\/[^/\s]+/, 'absolute /Users path'],
  [/\/usr\/(?:lib|local)\//, 'absolute /usr path'],
  [/\/tmp\//, 'absolute /tmp path'],
  [/(?:^|[\s"'(])[A-Za-z]:[\\/][^\s]/, 'absolute Windows path'],
]

const SECRET_PATTERNS = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\b(?:sk-[A-Za-z0-9]{20,}|ghp_[A-Za-z0-9]{30,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/, 'access token'],
  [/\bBearer\s+[A-Za-z0-9._-]{20,}/, 'bearer token'],
]

function fail(message) {
  throw new Error(message)
}

function sanitize(text) {
  let result = text
  for (const [pattern, replacement] of PATH_REPLACEMENTS) {
    result = result.replace(pattern, () => replacement)
  }
  return result
}

function assertPortable(relative, text) {
  for (const [pattern, label] of ABSOLUTE_PATTERNS) {
    if (pattern.test(text)) fail(`${relative}: ${label} found in portable artifact`)
  }
  for (const [pattern, label] of SECRET_PATTERNS) {
    if (pattern.test(text)) fail(`${relative}: possible ${label} found in portable artifact`)
  }
}

function writeString(buffer, offset, length, value) {
  const bytes = Buffer.from(value, 'utf8')
  if (bytes.length > length) fail(`tar field too long: ${value}`)
  bytes.copy(buffer, offset)
}

function writeOctal(buffer, offset, length, value) {
  const text = value.toString(8).padStart(length - 1, '0') + '\0'
  buffer.write(text, offset, length, 'ascii')
}

function tarHeader(name, size) {
  if (Buffer.byteLength(name, 'utf8') > 100) fail(`tar path too long: ${name}`)
  const header = Buffer.alloc(512)
  writeString(header, 0, 100, name)
  writeOctal(header, 100, 8, 0o644)
  writeOctal(header, 108, 8, 0)
  writeOctal(header, 116, 8, 0)
  writeOctal(header, 124, 12, size)
  writeOctal(header, 136, 12, 0)
  header.fill(0x20, 148, 156)
  header.write('0', 156, 1, 'ascii') // regular file
  writeString(header, 257, 6, 'ustar\0')
  writeString(header, 263, 2, '00')
  writeString(header, 265, 32, 'root')
  writeString(header, 297, 32, 'root')
  let checksum = 0
  for (const byte of header) checksum += byte
  header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii')
  return header
}

function pad512(data) {
  const remainder = data.length % 512
  return remainder === 0 ? Buffer.alloc(0) : Buffer.alloc(512 - remainder)
}

function buildTar(entries) {
  const chunks = []
  for (const { name, data } of entries) {
    chunks.push(tarHeader(name, data.length), data, pad512(data))
  }
  chunks.push(Buffer.alloc(1024))
  return Buffer.concat(chunks)
}

async function main() {
  const manifestPath = path.join(ROOT, 'package.json')
  const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'))
  const version = String(manifest.version || '')
  if (!/^\d+\.\d+\.\d+(?:[-+][0-9A-Za-z.-]+)?$/.test(version)) fail(`invalid package version: ${JSON.stringify(version)}`)

  const folder = `dsh-promt-notes-${version}`
  const stage = path.join(DIST, folder)
  const archiveName = `${folder}.tar.gz`
  const archivePath = path.join(DIST, archiveName)

  for (const relative of FILES) {
    try {
      const stat = await fsp.stat(path.join(ROOT, relative))
      if (!stat.isFile()) fail(`not a file: ${relative}`)
    } catch (error) {
      fail(`missing required file: ${relative} (${error.message})`)
    }
  }

  await fsp.rm(stage, { recursive: true, force: true })
  await fsp.mkdir(stage, { recursive: true })

  const entries = []
  for (const relative of FILES) {
    const source = path.join(ROOT, relative)
    const target = path.join(stage, relative)
    const text = sanitize(await fsp.readFile(source, 'utf8'))
    assertPortable(relative, text)
    await fsp.mkdir(path.dirname(target), { recursive: true })
    await fsp.writeFile(target, text, { encoding: 'utf8', mode: 0o644 })
    entries.push({ name: `${folder}/${relative}`, data: Buffer.from(text, 'utf8') })
  }

  // Deterministic archive: sorted paths, zero mtime/uid/gid, fixed gzip level.
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
  const archive = zlib.gzipSync(buildTar(entries), { level: 9 })
  await fsp.writeFile(archivePath, archive, { mode: 0o644 })

  const hash = createHash('sha256').update(archive).digest('hex')
  const checksumLine = `${hash}  ${archiveName}\n`
  await fsp.writeFile(path.join(DIST, 'SHA256SUMS'), checksumLine, { encoding: 'utf8', mode: 0o644 })

  const stat = await fsp.stat(archivePath)
  console.log(`portable bundle: dist/${archiveName}`)
  console.log(`version: ${version}`)
  console.log(`files: ${entries.length}`)
  console.log(`size: ${stat.size} bytes`)
  console.log(`sha256: ${hash}`)
  console.log(`checksum: dist/SHA256SUMS`)
}

main().catch((error) => {
  console.error(`package: ${error && error.stack ? error.stack : error}`)
  process.exitCode = 1
})
