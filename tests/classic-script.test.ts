/**
 * Classic-script and re-execution test for the built browser half.
 *
 * DSH serves client bundles as classic scripts and can evaluate the same file
 * again in one page after a disable/enable cycle or an HMR rebuild. The built
 * file must therefore be one self-contained IIFE that calls the module loader
 * exactly once and can run twice without colliding with its own bindings.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createContext, runInContext } from 'node:vm'

import { PACKAGE_NAME } from '../src/constants.ts'

const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')

interface Registration {
  id: string
  factory: unknown
}

test('lib/client.js is one classic script with a single loader registration', () => {
  // A classic script cannot carry top-level module syntax.
  assert.doesNotMatch(source, /^\s*(?:import|export)\s/m, 'lib/client.js must not contain top-level import/export')
  const loads = source.match(/__ModuleLoader__\.load\s*\(/g) ?? []
  assert.equal(loads.length, 1, 'lib/client.js must call __ModuleLoader__.load exactly once')
})

test('evaluating lib/client.js twice in one page registers twice without throwing', () => {
  const registrations: Registration[] = []
  const window = {
    __ModuleLoader__: {
      load(registration: Registration): void {
        registrations.push(registration)
      },
    },
  }
  const context = createContext({ window, console })
  runInContext(source, context, { filename: 'client.js' })
  runInContext(source, context, { filename: 'client.js' })
  assert.equal(registrations.length, 2, 'both evaluations must register')
  for (const registration of registrations) {
    assert.equal(registration.id, PACKAGE_NAME)
    assert.equal(typeof registration.factory, 'function')
  }
})
