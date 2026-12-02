import test from 'node:test'
import assert from 'node:assert/strict'
import { promises as fsp } from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

test('client bundle evaluates and exposes the DSH client module shape', async () => {
  const source = await fsp.readFile(path.join(ROOT, 'client.js'), 'utf8')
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
  }
  vm.runInNewContext(source, sandbox, { filename: 'client.js' })
  assert.ok(captured, 'ModuleLoader.load was not called')
  assert.equal(captured.id, 'dsh-promt-notes')
  assert.equal(typeof captured.factory, 'function')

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
  assert.equal(moduleExports.name, 'promt-notes')
  assert.deepEqual(Array.from(moduleExports.inject), ['slots', 'locale', 'uiWorkspace'])
  assert.equal(typeof moduleExports.apply, 'function')
})
