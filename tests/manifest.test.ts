/**
 * Manifest invariants for prompt fragments.
 *
 * A bundle installs by resolving this package by name and reading the patch it
 * names, so the patch, the manifest, the committed `lib/` output and the
 * declared dependencies must agree. Every `files` entry and every export
 * target must exist, or a linked or git install ships a broken package.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile, readdir, stat } from 'node:fs/promises'
import { createRequire } from 'node:module'

import * as host from '../lib/index.js'
import { ENTRY_ID, PACKAGE_NAME } from '../src/constants.ts'

interface Manifest {
  readonly name: string
  readonly type: string
  readonly main: string
  readonly types: string
  readonly files: readonly string[]
  readonly exports: Record<string, string | Record<string, string>>
  readonly peerDependencies: Record<string, string>
  readonly devDependencies: Record<string, string>
  readonly dsh: {
    readonly bundle: { readonly patch: string }
    readonly client: { readonly platform: string; readonly immediately: boolean }
  }
}

const manifest = JSON.parse(
  await readFile(new URL('../package.json', import.meta.url), 'utf8'),
) as Manifest
const patch = await readFile(new URL('../cordis.patch.yml', import.meta.url), 'utf8')

/**
 * @param relative Bundle-relative path.
 * @returns True when the path exists.
 */
async function bundlePathExists(relative: string): Promise<boolean> {
  try {
    await stat(new URL(`../${relative}`, import.meta.url))
    return true
  } catch {
    return false
  }
}

/**
 * @param relative Bundle-relative glob with `*` placeholders.
 * @returns True when at least one file matches.
 */
async function bundleGlobMatches(relative: string): Promise<boolean> {
  const slash = relative.lastIndexOf('/')
  const directory = relative.slice(0, slash)
  const pattern = relative.slice(slash + 1)
  const names = await readdir(new URL(`../${directory}/`, import.meta.url))
  const source = '^' + pattern.split('*').map((part) => {
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }).join('.*') + '$'
  const regex = new RegExp(source)
  return names.some(name => regex.test(name))
}

/**
 * @param value One export target or a nested condition map.
 * @param targets Collected target strings.
 * @returns Every target string under the value.
 */
function collectTargets(value: unknown, targets: string[] = []): string[] {
  if (typeof value === 'string') {
    targets.push(value)
  } else if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value)) collectTargets(nested, targets)
  }
  return targets
}

test('the bundle patch names the row and package the manifest and lib provide', () => {
  assert.equal(manifest.name, PACKAGE_NAME)
  assert.equal(manifest.type, 'module')
  assert.equal(manifest.main, './lib/index.js')
  assert.equal(manifest.types, './lib/index.d.ts')
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  assert.deepEqual(manifest.dsh.client, { platform: 'web', immediately: true })
  assert.equal(manifest.exports['./client'], './lib/client.js')

  const escapedRow = ENTRY_ID.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  assert.match(patch, new RegExp(`id:\\s*${escapedRow}`))
  const escapedName = PACKAGE_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  assert.match(patch, new RegExp(escapedName))

  assert.equal(typeof host.apply, 'function')
  assert.ok(Array.isArray(host.inject))
  assert.ok(host.inject.includes('systemPrompt'))
  assert.notEqual(host.Config, undefined)
})

test('every files entry and export target exists', async () => {
  for (const entry of manifest.files) {
    const exists = entry.includes('*') ? await bundleGlobMatches(entry) : await bundlePathExists(entry)
    assert.ok(exists, `files entry "${entry}" does not exist`)
  }
  for (const target of collectTargets(manifest.exports)) {
    const relative = target.startsWith('./') ? target.slice(2) : target
    const exists = relative.includes('*') ? await bundleGlobMatches(relative) : await bundlePathExists(relative)
    assert.ok(exists, `export target "${target}" does not exist`)
  }
  for (const entry of ['lib/index.js', 'lib/index.d.ts', 'lib/client.js', 'cordis.patch.yml', 'icon.svg', 'locale/*.json']) {
    assert.ok(manifest.files.includes(entry), `the files list must include "${entry}"`)
  }
})

test('every declared dependency resolves from the bundle installation', async () => {
  const require = createRequire(import.meta.url)
  const declared = new Set([
    ...Object.keys(manifest.peerDependencies),
    ...Object.keys(manifest.devDependencies),
  ])
  for (const name of declared) {
    // Types-only packages (@types/*) have no runtime entry, so resolve the
    // manifest every declared package must ship and check its declared name.
    const resolved = require.resolve(`${name}/package.json`)
    await stat(resolved)
    const installed = JSON.parse(await readFile(resolved, 'utf8')) as { name?: string }
    assert.equal(installed.name, name, `${name} must resolve to the installed package of that name`)
  }
  for (const [name, range] of Object.entries(manifest.peerDependencies)) {
    assert.equal(
      manifest.devDependencies[name],
      range,
      `${name} must be declared in devDependencies at the peer range so the tests run the same engine`,
    )
  }
})
