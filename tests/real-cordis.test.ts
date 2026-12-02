/**
 * Real-Cordis tests for prompt fragments.
 *
 * The other Host test uses a hand-written fake context, which hands out plain
 * service properties. Cordis resolves `ctx.<service>` through a Proxy trap that
 * throws `cannot get property "<name>" without inject` on a fiber whose
 * `inject` does not list that service; only `ctx.get(name)` is exempt. Two
 * shipped defects came from that difference (`ctx.remote` in the browser half
 * and `ctx.tools` in the preview), so these tests load the built Host and
 * browser halves into real `Context` instances and provide real `Service`
 * subclasses, deliberately omitting the optional services they must not require.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createContext, runInContext } from 'node:vm'

import { Context, Service } from '@deepseek-ai/cordis'
import type { AssembleContext, PromptAssembly, PromptPresentation } from '@deepseek-ai/dsh-system-prompt'

import * as host from '../lib/index.js'
import type { HostContext, PluginConfig } from '../lib/index.js'
import { ENTRY_ID, LOCALE_NS, PACKAGE_NAME, RPC_CHANNEL } from '../src/constants.ts'
import type { RuleInput } from '../src/rules.ts'
import type { ConfigForm, SettingsOp, Store } from '../src/client/controller.ts'
import type { PanelProps, Translate } from '../src/client/panel.ts'

const clientSource = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')

/** One RPC failure envelope. */
interface RpcFailure {
  readonly ok: false
  readonly error: {
    readonly code: string
    readonly message: string
    readonly details: Record<string, unknown>
  }
}

/** One RPC success envelope. */
interface RpcSuccess {
  readonly ok: true
  readonly value: unknown
}

type RpcEnvelope = RpcSuccess | RpcFailure

type RpcHandler = (endpoint: string, payload: unknown, signal: AbortSignal) => Promise<RpcEnvelope>

/** The status endpoint value this test reads. */
interface StatusValue {
  readonly enabled: boolean
  readonly ruleCount: number
  readonly errors: { index: number; message: string }[]
  readonly agents: { sessionId: string; title: string; preset?: string; applied: unknown[] }[]
}

/** The preview endpoint value this test reads. */
interface PreviewValue {
  readonly scope: 'agent' | 'deployment' | 'superseded' | 'unobserved'
  readonly sections: { name: string; before: string; after: string }[]
  readonly rendered: {
    readonly before: string
    readonly after: string
    readonly parts?: readonly { name: string; text: string }[]
  }
  readonly notes: string[]
}

/** One registration captured from the stub module loader. */
interface LoaderRegistration {
  readonly id: string
  readonly factory: (require: (name: string) => unknown) => ClientPlugin
}

/** The plugin object the built browser bundle's factory returns. */
interface ClientPlugin {
  readonly inject: string[]
  apply(ctx: Context): void
}

/** A prompt presentation the stubbed registry assembles. */
function fixture(): PromptPresentation {
  return {
    sections: [
      { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
      { name: 'plan:policy', text: 'Approval policy block.' },
    ],
    contexts: [],
    variables: {},
  }
}

/** Stub prompt registry; `assemble` runs the real Cordis waterfall unless bypassed. */
class SystemPromptStub extends Service {
  presentation: PromptPresentation = fixture()
  /** Every context passed to assemble, so a test can check the threaded signal. */
  readonly assembleContexts: AssembleContext[] = []
  /** Set false to simulate an assembly the plugin's listener never observed. */
  runWaterfall = true

  constructor(ctx: Context) {
    super(ctx, 'systemPrompt')
  }

  async assemble(context: AssembleContext): Promise<PromptAssembly> {
    this.assembleContexts.push(context)
    const raw = this.presentation
    if (!this.runWaterfall) return { ...raw, tools: [] }
    const transformed = await this.ctx.waterfall('system-prompt/assemble', raw, context, async () => raw)
    return { ...transformed, tools: [] }
  }
}

/** Stub settings presentation service. */
class SettingsStub extends Service {
  readonly calls: { presentation: { auto?: boolean }; owner: unknown }[] = []

  constructor(ctx: Context) {
    super(ctx, 'settings')
  }

  configure(presentation: { auto?: boolean }, owner?: unknown): () => void {
    this.calls.push({ presentation, owner })
    return () => {}
  }
}

/** Stub Connection service that records the RPC handler per channel. */
class ConnectionStub extends Service {
  readonly handlers = new Map<string, RpcHandler>()
  readonly rpc = {
    handle: (channel: string, handler: RpcHandler): (() => Promise<void>) => {
      this.handlers.set(channel, handler)
      return async () => {}
    },
  }

  constructor(ctx: Context) {
    super(ctx, 'connection')
  }
}

/** Minimal live agent the preview path can resolve. */
interface AgentLike {
  readonly id: string
  readonly model: { current(): unknown }
  readonly session: { readonly header: { readonly cwd: string; readonly agentPreset?: string } }
}

/** Stub agent registry, read by the endpoints through `ctx.get`. */
class AgentsStub extends Service {
  readonly agents = new Map<string, AgentLike>()

  constructor(ctx: Context) {
    super(ctx, 'agents')
  }

  list(): AgentLike[] {
    return [...this.agents.values()]
  }

  get(id: string): AgentLike | undefined {
    return this.agents.get(id)
  }
}

/** One tool-set resolution recorded by the stub. */
interface ToolResolveCall {
  readonly agent: AgentLike
  readonly modelSelection: unknown
  readonly signal: AbortSignal
}

/** Stub tool registry; the preview resolves and disposes one tool set. */
class ToolsStub extends Service {
  readonly resolveCalls: ToolResolveCall[] = []
  readonly disposed: number[] = []

  constructor(ctx: Context) {
    super(ctx, 'tools')
  }

  async resolve(call: ToolResolveCall): Promise<{ dispose(): void }> {
    this.resolveCalls.push(call)
    return { dispose: () => { this.disposed.push(1) } }
  }
}

/** Stub locale registry that rejects a second live registration like the real service. */
class LocaleStub extends Service {
  readonly registrations: { namespace: string; dictionaries: Record<string, Record<string, string>> }[] = []
  readonly active = new Set<string>()

  constructor(ctx: Context) {
    super(ctx, 'locale')
  }

  register(namespace: string, dictionaries: Record<string, Record<string, string>>): () => void {
    if (this.active.has(namespace)) {
      throw new Error(`locale namespace "${namespace}" already has a registration`)
    }
    this.active.add(namespace)
    this.registrations.push({ namespace, dictionaries })
    return () => { this.active.delete(namespace) }
  }
}

/** A form snapshot a test can put in any state the panel renders. */
type FormSnapshot =
  | { readonly status: 'loading' }
  | { readonly status: 'unavailable' }
  | {
      readonly status: 'ready'
      readonly value: { readonly enabled: boolean; readonly rules: readonly RuleInput[] }
      readonly revision: number
      readonly writable: boolean
    }

/** The shared form face with observable listeners and recorded writes. */
class StubForm implements ConfigForm {
  readonly listeners = new Set<() => void>()
  readonly mutations: { ops: readonly SettingsOp[]; expectedRevision: number | undefined }[] = []
  readonly sets: { field: string; value: unknown }[] = []
  snapshot: FormSnapshot = { status: 'ready', value: { enabled: true, rules: [] }, revision: 0, writable: true }
  /** A test assigns a pending promise to hold a write open. */
  setResult: boolean | Promise<boolean> = true
  mutateResult: boolean | Promise<boolean> = true

  getSnapshot(): FormSnapshot {
    return this.snapshot
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  async mutate(ops: readonly SettingsOp[], expectedRevision?: number): Promise<boolean> {
    this.mutations.push({ ops, expectedRevision })
    return await this.mutateResult
  }

  async set(field: string, value: unknown): Promise<boolean> {
    this.sets.push({ field, value })
    return await this.setResult
  }

  /** Publish a new snapshot to every subscribed panel, as the real form does. */
  publish(snapshot: FormSnapshot): void {
    this.snapshot = snapshot
    for (const listener of [...this.listeners]) listener()
  }
}

/** Stub config-form service for the browser half. */
class ConfigFormsStub extends Service {
  readonly forms = new Map<string, StubForm>()

  constructor(ctx: Context) {
    super(ctx, 'configForms')
  }

  get(entryId: string): StubForm {
    let form = this.forms.get(entryId)
    if (form === undefined) {
      form = new StubForm()
      this.forms.set(entryId, form)
    }
    return form
  }
}

/** One slot registration recorded by the stub. */
interface SlotRegistration {
  readonly name: string
  readonly key: string
  readonly locale: string
  readonly inject: () => unknown
}

/** What the slot's inject face carries after the hook-free rewiring. */
interface InjectedFace {
  readonly configForm: ConfigForm
  readonly store: Store
}

/** Stub slot registry for the browser half. */
class SlotsStub extends Service {
  readonly registrations: { options: SlotRegistration; component: unknown }[] = []

  constructor(ctx: Context) {
    super(ctx, 'slots')
  }

  inject(_name: string, register: () => () => void): () => void {
    return register()
  }

  register(options: SlotRegistration, component: unknown): () => void {
    this.registrations.push({ options, component })
    return () => {}
  }
}

/** Stub Connection service the browser store calls over RPC. */
class BrowserConnectionStub extends Service {
  readonly calls: { readonly channel: string; readonly endpoint: string; readonly payload: unknown }[] = []
  /** Endpoints that answer with a failure envelope instead of a value. */
  readonly failing = new Set<string>()
  status: StatusValue = {
    enabled: true,
    ruleCount: 0,
    errors: [],
    agents: [{ sessionId: 'session-1', title: 'C:/work', applied: [] }],
  }
  preview: PreviewValue = {
    scope: 'deployment',
    sections: [{ name: 'harness:identity', before: 'Before.', after: 'After.' }],
    rendered: { before: 'Before.', after: 'After.' },
    notes: [],
  }

  readonly rpc = {
    call: async (channel: string, endpoint: string, payload: unknown): Promise<RpcEnvelope> => {
      this.calls.push({ channel, endpoint, payload })
      if (this.failing.has(endpoint)) {
        return { ok: false, error: { code: 'stub-failure', message: `${endpoint} failed`, details: {} } }
      }
      if (endpoint === 'status') return { ok: true, value: this.status }
      if (endpoint === 'preview' || endpoint === 'reset') return { ok: true, value: this.preview }
      return { ok: false, error: { code: 'unknown-endpoint', message: `${endpoint} is not handled`, details: {} } }
    },
  }

  constructor(ctx: Context) {
    super(ctx, 'connection')
  }
}

/* ------------------------------------------------------------------------ *
 * A small React hook runtime
 *
 * The panel owns its state and its form/store subscriptions, so a stub whose
 * useEffect does nothing cannot show either. This runtime keeps one state cell
 * per hook position and an effect queue after each render, the way React does.
 * createElement returns plain nodes the assertions walk. No dependency is
 * added; the panel under test is the real one from lib/client.js.
 * ------------------------------------------------------------------------ */

/** One element produced by the runtime; text children stay strings. */
interface ElementNode {
  readonly type: unknown
  readonly props: Record<string, unknown>
}

interface StateCell {
  readonly kind: 'state'
  value: unknown
}

interface EffectCell {
  readonly kind: 'effect'
  readonly deps: readonly unknown[] | undefined
  readonly run: () => void | (() => void)
  cleanup: void | (() => void)
}

type HookCell = StateCell | EffectCell

function isElementNode(value: unknown): value is ElementNode {
  return typeof value === 'object' && value !== null && 'type' in value && 'props' in value
}

/** @returns A plain node the walkers below can traverse. */
function createElement(type: unknown, props?: Record<string, unknown> | null, ...children: unknown[]): ElementNode {
  return { type, props: { ...(props ?? {}), children } }
}

/** @returns True when both dependency arrays have the same values. */
function sameDeps(a: readonly unknown[] | undefined, b: readonly unknown[] | undefined): boolean {
  if (a === undefined || b === undefined) return false
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
}

interface HookRuntime {
  readonly react: {
    createElement: typeof createElement
    useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void]
    useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void
  }
  readonly tree: unknown
  readonly renders: number
  mount(component: (props: never) => unknown, props: unknown): void
  unmount(): void
}

/** Build a hook runtime and mount one component at a time. */
function createHookRuntime(): HookRuntime {
  let cells: HookCell[] = []
  let nextCells: HookCell[] = []
  let pendingEffects: { cell: EffectCell; previous: EffectCell | undefined }[] = []
  let cursor = 0
  let component: ((props: never) => unknown) | undefined
  let props: unknown
  let mounted = false
  let rendering = false
  let committing = false
  let needsRender = false
  let tree: unknown
  let renders = 0

  const schedule = (): void => {
    needsRender = true
    if (!rendering && !committing) renderLoop()
  }

  const commit = (): void => {
    const entries = pendingEffects
    pendingEffects = []
    committing = true
    try {
      for (const entry of entries) {
        if (entry.previous?.cleanup !== undefined) entry.previous.cleanup()
        entry.cell.cleanup = entry.cell.run()
      }
    } finally {
      committing = false
    }
  }

  const renderOnce = (): void => {
    if (component === undefined) throw new Error('the hook runtime has no component to render')
    nextCells = []
    pendingEffects = []
    cursor = 0
    rendering = true
    try {
      tree = component(props as never)
    } finally {
      rendering = false
    }
    cells = nextCells
    renders += 1
    commit()
  }

  const renderLoop = (): void => {
    if (!mounted) return
    let passes = 0
    while (needsRender && mounted) {
      needsRender = false
      renderOnce()
      passes += 1
      if (passes > 200) throw new Error('the hook runtime did not settle')
    }
  }

  const useState = <T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void] => {
    const index = cursor
    cursor += 1
    const previous = cells[index]
    let cell: StateCell
    if (previous !== undefined && previous.kind === 'state') {
      cell = previous
    } else {
      cell = { kind: 'state', value: typeof initial === 'function' ? (initial as () => T)() : initial }
    }
    nextCells.push(cell)
    const set = (update: T | ((previous: T) => T)): void => {
      const value = typeof update === 'function' ? (update as (previous: T) => T)(cell.value as T) : update
      if (Object.is(value, cell.value)) return
      cell.value = value
      schedule()
    }
    return [cell.value as T, set]
  }

  const useEffect = (effect: () => void | (() => void), deps?: readonly unknown[]): void => {
    const index = cursor
    cursor += 1
    const previous = cells[index]
    if (previous !== undefined && previous.kind === 'effect' && sameDeps(previous.deps, deps)) {
      nextCells.push(previous)
      return
    }
    const cell: EffectCell = { kind: 'effect', deps, run: effect, cleanup: undefined }
    nextCells.push(cell)
    pendingEffects.push({ cell, previous: previous !== undefined && previous.kind === 'effect' ? previous : undefined })
  }

  return {
    react: { createElement, useState, useEffect },
    get tree() { return tree },
    get renders() { return renders },
    mount(nextComponent, nextProps): void {
      component = nextComponent
      props = nextProps
      cells = []
      mounted = true
      needsRender = true
      renderLoop()
    },
    unmount(): void {
      mounted = false
      committing = true
      try {
        for (const cell of cells) {
          if (cell.kind === 'effect' && cell.cleanup !== undefined) cell.cleanup()
        }
      } finally {
        committing = false
      }
      cells = []
      nextCells = []
      tree = undefined
    },
  }
}

interface HostContextOptions {
  /** Load a stub `tools` service; omitted by default so the no-tools paths are exercised. */
  readonly tools?: boolean
}

interface HostHarness {
  readonly ctx: Context
  readonly systemPrompt: SystemPromptStub
  readonly settings: SettingsStub
  readonly connection: ConnectionStub
  readonly agents: AgentsStub
  readonly tools?: ToolsStub
}

/**
 * Build a real root context with the services the Host half needs. `tools` is
 * omitted unless a test asks for it.
 * @param options Which optional services to load.
 * @returns The context and its stub services.
 */
async function createHostContext(options: HostContextOptions = {}): Promise<HostHarness> {
  const ctx = new Context()
  await ctx.plugin(SystemPromptStub)
  await ctx.plugin(SettingsStub)
  await ctx.plugin(ConnectionStub)
  await ctx.plugin(AgentsStub)
  if (options.tools === true) await ctx.plugin(ToolsStub)
  const agents = ctx.get('agents') as unknown as AgentsStub
  agents.agents.set('session-1', {
    id: 'session-1',
    model: { current: () => ({ provider: 'deepseek', model: 'chat' }) },
    session: { header: { cwd: 'C:/work' } },
  })
  return {
    ctx,
    systemPrompt: ctx.get('systemPrompt') as unknown as SystemPromptStub,
    settings: ctx.get('settings') as unknown as SettingsStub,
    connection: ctx.get('connection') as unknown as ConnectionStub,
    agents,
    tools: options.tools === true ? ctx.get('tools') as unknown as ToolsStub : undefined,
  }
}

/**
 * Load the built Host half into the harness context.
 * @param harness Real-Cordis harness.
 * @param rules Live rule list handed to the plugin.
 */
async function loadHost(harness: HostHarness, rules: readonly RuleInput[]): Promise<void> {
  const config: PluginConfig = {
    enabled: { get: () => true },
    rules: { get: () => rules },
  }
  await harness.ctx.plugin({
    inject: host.inject,
    apply: (pluginCtx: Context) => { host.apply(pluginCtx as unknown as HostContext, config) },
  })
}

/** @returns The preview handler the Host half registered. */
function previewHandler(harness: HostHarness): RpcHandler {
  const handler = harness.connection.handlers.get(RPC_CHANNEL)
  assert.ok(handler !== undefined, `the Host half must register ${RPC_CHANNEL}`)
  return handler
}

/** The clipboard member the built Copy button calls. */
interface ClipboardLike {
  writeText(text: string): Promise<void>
}

/**
 * Evaluate the built browser bundle and build the plugin object its factory returns.
 * @param react The hook runtime's React members the built factory receives.
 * @param clipboard Clipboard the bundle's Copy button writes to, when a test clicks it.
 * @returns The browser plugin to load into a real Context.
 */
function loadBrowserPlugin(react: unknown, clipboard?: ClipboardLike): ClientPlugin {
  const registrations: LoaderRegistration[] = []
  const window = {
    __ModuleLoader__: {
      load(registration: LoaderRegistration): void {
        registrations.push(registration)
      },
    },
  }
  const vmContext = createContext({
    window,
    console,
    navigator: clipboard === undefined ? {} : { clipboard },
  })
  runInContext(clientSource, vmContext, { filename: 'client.js' })
  assert.equal(registrations.length, 1)
  return registrations[0].factory((name) => {
    if (name === 'react') return react
    throw new Error(`unexpected client module "${name}"`)
  })
}

/** Translator that marks every requested key, so a test can assert which branch rendered. */
const translate: Translate = (key, values) =>
  values === undefined ? `@${key}` : `@${key}(${JSON.stringify(values)})`

/** @returns A ready form snapshot with the given rules and revision. */
function readySnapshot(rules: readonly RuleInput[], revision: number): FormSnapshot {
  return { status: 'ready', value: { enabled: true, rules }, revision, writable: true }
}

/** Every element of a rendered tree, calling function components the way React would. */
function elementsOf(root: unknown): ElementNode[] {
  const found: ElementNode[] = []
  const visit = (node: unknown): void => {
    if (Array.isArray(node)) {
      for (const child of node) visit(child)
      return
    }
    if (!isElementNode(node)) return
    found.push(node)
    if (typeof node.type === 'function') {
      visit((node.type as (props: unknown) => unknown)(node.props))
      return
    }
    visit(node.props.children)
  }
  visit(root)
  return found
}

/** @returns The text content of a rendered tree. */
function textOf(root: unknown): string {
  if (Array.isArray(root)) return root.map(textOf).join('')
  if (typeof root === 'string') return root
  if (typeof root === 'number') return String(root)
  if (!isElementNode(root)) return ''
  if (typeof root.type === 'function') return textOf((root.type as (props: unknown) => unknown)(root.props))
  return textOf(root.props.children)
}

/** @returns The elements whose className list contains `name`. */
function byClass(root: unknown, name: string): ElementNode[] {
  return elementsOf(root).filter((element) => {
    const className = element.props.className
    return typeof className === 'string' && className.split(/\s+/).includes(name)
  })
}

/** @returns The elements with the given ARIA role. */
function byRole(root: unknown, role: string): ElementNode[] {
  return elementsOf(root).filter(element => element.props.role === role)
}

/** @returns Every button whose text content is exactly `text`. */
function buttonsByText(root: unknown, text: string): ElementNode[] {
  return elementsOf(root).filter(element => element.type === 'button' && textOf(element) === text)
}

/** A promise a test resolves at the moment it chooses. */
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
  let resolve: (value: T) => void = () => {}
  const promise = new Promise<T>((settle) => { resolve = settle })
  return { promise, resolve }
}

/** Let queued promises and immediates settle. */
async function drain(): Promise<void> {
  await new Promise<void>((resolve) => { setImmediate(resolve) })
}

/** Counts of the store subscriptions the panel opens and closes. */
interface SubscriptionProbe {
  active: number
  subscribed: number
  disposed: number
}

/** Wrap a store's subscribe so a test can see the panel's subscription lifetime. */
function probeSubscriptions(store: Store): SubscriptionProbe {
  const probe: SubscriptionProbe = { active: 0, subscribed: 0, disposed: 0 }
  const subscribe = store.subscribe.bind(store)
  store.subscribe = (listener) => {
    probe.active += 1
    probe.subscribed += 1
    const dispose = subscribe(listener)
    return () => {
      probe.active -= 1
      probe.disposed += 1
      dispose()
    }
  }
  return probe
}

/** What a browser harness may add to the composition. */
interface BrowserHarnessOptions {
  /** Load a stub Connection service so the store can fetch status and preview. */
  readonly connection?: boolean
}

/** A real Context carrying the browser half's services and its mounted panel. */
interface BrowserHarness {
  readonly ctx: Context
  readonly slots: SlotsStub
  readonly locale: LocaleStub
  readonly forms: ConfigFormsStub
  readonly connection: BrowserConnectionStub | undefined
  /** Text the mounted panel's Copy button wrote. */
  readonly clipboardWrites: string[]
  readonly runtime: HookRuntime
  readonly form: StubForm
  readonly face: InjectedFace
  readonly component: (props: PanelProps) => unknown
  mount(t?: Translate): void
  unmount(): void
}

/**
 * Load the built browser half with a fresh hook runtime, apply it on a real
 * Context, and prepare the registered panel plus its inject face.
 * @param options Whether to load the stub Connection service.
 * @returns The harness a test mounts and unmounts.
 */
async function createBrowserHarness(options: BrowserHarnessOptions = {}): Promise<BrowserHarness> {
  const runtime = createHookRuntime()
  const clipboardWrites: string[] = []
  const plugin = loadBrowserPlugin(runtime.react, {
    writeText: async (text: string): Promise<void> => { clipboardWrites.push(text) },
  })
  const ctx = new Context()
  await ctx.plugin(LocaleStub)
  await ctx.plugin(ConfigFormsStub)
  await ctx.plugin(SlotsStub)
  if (options.connection === true) await ctx.plugin(BrowserConnectionStub)
  await ctx.plugin(plugin)

  const slots = ctx.get('slots') as unknown as SlotsStub
  const locale = ctx.get('locale') as unknown as LocaleStub
  const forms = ctx.get('configForms') as unknown as ConfigFormsStub
  const connection = options.connection === true
    ? ctx.get('connection') as unknown as BrowserConnectionStub
    : undefined
  const registration = slots.registrations[0]
  assert.ok(registration !== undefined, 'apply must register exactly one panel')
  const face = registration.options.inject() as InjectedFace
  const component = registration.component as (props: PanelProps) => unknown
  return {
    ctx,
    slots,
    locale,
    forms,
    connection,
    clipboardWrites,
    runtime,
    form: forms.get(ENTRY_ID),
    face,
    component,
    mount(t?: Translate): void {
      runtime.mount(component, { view: 'page', t: t ?? translate, ...face })
    },
    unmount(): void {
      runtime.unmount()
    },
  }
}

/**
 * Build a translator backed by the bundle's own inlined English dictionary, so a
 * test asserts the shipped copy instead of a test token.
 * @param harness Browser harness whose locale registration has the dictionaries.
 * @returns A translator that substitutes `{name}` placeholders.
 */
function englishDictionary(harness: BrowserHarness): Translate {
  const settings = harness.locale.registrations[0]?.dictionaries.en ?? {}
  return (key, values) => {
    const template = settings[key] ?? key
    if (values === undefined) return template
    return template.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match)
  }
}

test('the Host half loads on a real Context without a tools service and still applies rules', async () => {
  const harness = await createHostContext()
  assert.equal(harness.ctx.get('tools'), undefined, 'the composition deliberately has no tools service')

  await loadHost(harness, [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }])

  const assembly = await harness.ctx.systemPrompt.assemble({})
  assert.deepEqual(assembly.sections.map(section => section.name), ['harness:identity', 'plan:policy'])
  assert.equal(assembly.sections[0].text, 'You are a coding assistant.')
  assert.equal(assembly.sections[1].text, 'Approval policy block.')
  assert.ok(harness.connection.handlers.has(RPC_CHANNEL), 'apply() finished its connection registration')
  assert.deepEqual(harness.settings.calls.map(call => call.presentation), [{ auto: false }])
})

test('a session preview with no tools service returns a tools-unavailable failure envelope', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  assert.equal(harness.ctx.get('tools'), undefined)

  const handler = previewHandler(harness)
  const envelope = await handler('preview', { sessionId: 'session-1' }, new AbortController().signal)
  assert.equal(envelope.ok, false, 'the preview must answer with a failure envelope, not throw')
  const failure = envelope as RpcFailure
  assert.equal(failure.error.code, 'tools-unavailable')
  assert.equal(typeof failure.error.message, 'string')
  assert.equal(typeof failure.error.details, 'object')
  assert.notStrictEqual(failure.error.details, null)
  assert.deepEqual(failure.error.details, {})
})

test('status still succeeds with no tools service', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }])
  assert.equal(harness.ctx.get('tools'), undefined)

  const envelope = await previewHandler(harness)('status', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as StatusValue
  assert.equal(value.enabled, true)
  assert.equal(value.ruleCount, 1)
  assert.deepEqual(value.agents.map(agent => ({ sessionId: agent.sessionId, title: agent.title })), [
    { sessionId: 'session-1', title: 'C:/work' },
  ])
})

test('the browser half applies on a real Context without a remote service and registers its slot', async () => {
  const plugin = loadBrowserPlugin(createHookRuntime().react)

  const ctx = new Context()
  await ctx.plugin(LocaleStub)
  await ctx.plugin(ConfigFormsStub)
  await ctx.plugin(SlotsStub)
  assert.equal(ctx.get('remote'), undefined, 'the composition deliberately has no remote service')

  await ctx.plugin(plugin)

  const slots = ctx.get('slots') as unknown as SlotsStub
  const locale = ctx.get('locale') as unknown as LocaleStub
  const forms = ctx.get('configForms') as unknown as ConfigFormsStub
  assert.equal(slots.registrations.length, 1)
  assert.equal(slots.registrations[0].options.name, 'plugins.bundle.config')
  assert.equal(slots.registrations[0].options.key, PACKAGE_NAME)
  assert.equal(slots.registrations[0].options.locale, LOCALE_NS)
  assert.equal(typeof slots.registrations[0].component, 'function')
  assert.deepEqual(locale.registrations.map(registration => registration.namespace), [LOCALE_NS])
  assert.equal(
    forms.get(ENTRY_ID).listeners.size,
    0,
    'apply must not subscribe to the form; the panel subscribes when it mounts',
  )
})

test('an uninjected service property read throws while ctx.get returns undefined', async () => {
  const ctx = new Context()
  await ctx.plugin(SystemPromptStub)
  const observed: {
    getTools?: unknown
    propertyError?: string
    injectedAssemble?: string
    getSystemPromptAssemble?: string
  } = {}

  const probe = {
    inject: ['systemPrompt'],
    apply(probeCtx: Context): void {
      observed.getTools = probeCtx.get('tools')
      observed.injectedAssemble = typeof probeCtx.systemPrompt.assemble
      observed.getSystemPromptAssemble = typeof (probeCtx.get('systemPrompt') as { assemble: unknown }).assemble
      const unchecked = probeCtx as unknown as Record<string, unknown>
      try {
        void unchecked.tools
      } catch (error) {
        observed.propertyError = error instanceof Error ? error.message : String(error)
      }
    },
  }
  await ctx.plugin(probe)

  assert.equal(observed.getTools, undefined, 'ctx.get never throws and reports the missing service')
  assert.match(observed.propertyError ?? '', /cannot get property "tools" without inject/)
  assert.equal(observed.injectedAssemble, 'function', 'an injected service is readable as a property')
  assert.equal(observed.getSystemPromptAssemble, 'function')
})

test('a listener that re-enters assembly sees the rules applied exactly once', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [
    { action: 'rewrite', section: 'harness:identity', find: 'coding agent', replace: 'coding agent, not a chatbot' },
  ])
  harness.systemPrompt.presentation = {
    sections: [{ name: 'harness:identity', text: 'You are a coding agent.' }],
    contexts: [],
    variables: {},
  }

  const nested: PromptPresentation[] = []
  let inside = false
  const dispose = harness.ctx.on('system-prompt/assemble', async (_assembly, context, next) => {
    if (inside) return next()
    inside = true
    try {
      const result = await harness.ctx.systemPrompt.assemble(context)
      nested.push(result)
      return result
    } finally {
      inside = false
    }
  })
  try {
    const assembly = await harness.ctx.systemPrompt.assemble({})
    assert.equal(nested.length, 1, 'the listener must actually re-enter assembly')
    assert.equal(assembly.sections[0].text, 'You are a coding agent, not a chatbot.')
    assert.equal(
      assembly.sections[0].text.split('not a chatbot').length - 1,
      1,
      'the rule must apply exactly once across the re-entrant passes',
    )
  } finally {
    dispose()
  }
})

test('a session preview with no cached assembly reports unobserved', async () => {
  const harness = await createHostContext({ tools: true })
  await loadHost(harness, [])
  assert.ok(harness.tools !== undefined, 'the composition must provide the tools service for this path')
  harness.systemPrompt.runWaterfall = false

  const envelope = await previewHandler(harness)('preview', { sessionId: 'session-1' }, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.scope, 'unobserved')
  assert.deepEqual(value.sections, [])
  assert.deepEqual(value.rendered, { before: '', after: '', parts: [] })
  assert.deepEqual(value.notes, ['no-live-assembly'])
})

test('the preview threads the RPC abort signal into tools.resolve and systemPrompt.assemble', async () => {
  const harness = await createHostContext({ tools: true })
  await loadHost(harness, [])
  const tools = harness.tools
  assert.ok(tools !== undefined, 'the composition must provide the tools service for this path')
  const handler = previewHandler(harness)

  const sessionSignal = new AbortController().signal
  const sessionEnvelope = await handler('preview', { sessionId: 'session-1' }, sessionSignal)
  assert.equal(sessionEnvelope.ok, true)
  assert.equal(tools.resolveCalls.length, 1)
  assert.strictEqual(tools.resolveCalls[0].signal, sessionSignal)
  assert.equal(tools.resolveCalls[0].agent.id, 'session-1')
  assert.equal(harness.systemPrompt.assembleContexts.length, 1)
  assert.strictEqual(harness.systemPrompt.assembleContexts[0].signal, sessionSignal)

  const deploymentSignal = new AbortController().signal
  const deploymentEnvelope = await handler('preview', undefined, deploymentSignal)
  assert.equal(deploymentEnvelope.ok, true)
  assert.equal(harness.systemPrompt.assembleContexts.length, 2)
  assert.strictEqual(harness.systemPrompt.assembleContexts[1].signal, deploymentSignal)
})

test('a second apply of the browser half on the same real Context does not collide with the locale registration', async () => {
  const plugin = loadBrowserPlugin(createHookRuntime().react)
  const ctx = new Context()
  await ctx.plugin(LocaleStub)
  await ctx.plugin(ConfigFormsStub)
  await ctx.plugin(SlotsStub)
  const locale = ctx.get('locale') as unknown as LocaleStub
  const slots = ctx.get('slots') as unknown as SlotsStub

  const first = await ctx.plugin(plugin)
  assert.deepEqual([...locale.active], [LOCALE_NS])
  assert.equal(locale.registrations.length, 1)
  assert.equal(slots.registrations.length, 1)

  await first.dispose()
  assert.deepEqual([...locale.active], [], 'disposing the fiber must release the locale namespace')

  await ctx.plugin(plugin)
  assert.deepEqual([...locale.active], [LOCALE_NS])
  assert.equal(locale.registrations.length, 2)
  assert.equal(slots.registrations.length, 2)
})

test('the slot inject face is a plain object carrying a form and a store with no hook-shaped member', async () => {
  const harness = await createBrowserHarness()
  const registration = harness.slots.registrations[0]
  assert.equal(harness.slots.registrations.length, 1, 'apply must register exactly one panel')
  assert.equal(registration.options.name, 'plugins.bundle.config')
  assert.equal(registration.options.key, PACKAGE_NAME)

  const face = registration.options.inject()
  assert.notEqual(typeof face, 'function', 'the inject face must be a value, not a component or hook')
  // The bundle runs in its own vm realm, so a plain object literal has that
  // realm's Object.prototype, not this module's.
  const prototype = Object.getPrototypeOf(face)
  assert.ok(
    prototype === null || Object.getPrototypeOf(prototype) === null,
    'the inject face must be a plain object, not a component or hook',
  )
  const record = face as unknown as Record<string, unknown>
  assert.deepEqual(Object.keys(record).sort(), ['configForm', 'store'])
  for (const [name, value] of Object.entries(record)) {
    assert.notEqual(typeof value, 'function', `${name} must be a value the panel reads, not a function it calls as a hook`)
    assert.equal(typeof value, 'object', `${name} must be an object`)
    assert.notEqual(value, null, `${name} must be present`)
    assert.doesNotMatch(name, /^use[A-Z]/, 'the inject face must carry no hook-named member')
  }
  assert.strictEqual(record.configForm, harness.form, 'the face must carry the form for this entry id')

  const store = record.store as Store
  for (const method of ['getSnapshot', 'subscribe', 'loadPreview', 'refreshPreview', 'setEnabled', 'saveRules'] as const) {
    assert.equal(typeof store[method], 'function', `the injected store must expose ${method}`)
  }

  const again = registration.options.inject() as unknown as Record<string, unknown>
  assert.strictEqual(again.configForm, record.configForm, 'a second inject must hand out the same form')
  assert.strictEqual(again.store, record.store, 'a second inject must hand out the same store')
})

test('mounting the panel subscribes to the form and the store, and unmounting disposes both', async () => {
  const harness = await createBrowserHarness()
  const probe = probeSubscriptions(harness.face.store)
  assert.equal(harness.form.listeners.size, 0, 'apply must leave the form unsubscribed')
  assert.equal(probe.active, 0, 'apply must leave the store unsubscribed')

  harness.mount()
  assert.equal(harness.form.listeners.size, 1, 'the mounted panel must subscribe to the form')
  assert.equal(probe.active, 1, 'the mounted panel must subscribe to the store')
  assert.equal(probe.subscribed, 1)

  harness.unmount()
  assert.equal(harness.form.listeners.size, 0, 'unmounting must dispose the form subscription')
  assert.equal(probe.active, 0, 'unmounting must dispose the store subscription')
  assert.equal(probe.disposed, 1)
})

test('the panel re-reads the form snapshot when the form publishes a new one', async () => {
  const harness = await createBrowserHarness()
  harness.mount()
  assert.match(textOf(harness.runtime.tree), /@emptyRules/, 'the empty rule list must render its note')
  assert.equal(byClass(harness.runtime.tree, 'pf-card').length, 0)

  harness.form.publish(readySnapshot([{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }], 1))

  assert.equal(byClass(harness.runtime.tree, 'pf-card').length, 1, 'the published rule must appear after the re-read')
  assert.doesNotMatch(textOf(harness.runtime.tree), /@emptyRules/)
  assert.match(textOf(harness.runtime.tree), /@heading/)
})

test('the panel re-reads the store snapshot when the store publishes a new one', async () => {
  const harness = await createBrowserHarness()
  const pending = deferred<boolean>()
  harness.form.setResult = pending.promise
  harness.mount()

  const before = byRole(harness.runtime.tree, 'switch')
  assert.equal(before.length, 1)
  assert.equal(before[0].props.disabled, false)
  assert.equal(before[0].props['aria-checked'], true)

  const write = harness.face.store.setEnabled(false)
  const during = byRole(harness.runtime.tree, 'switch')
  assert.equal(during.length, 1)
  assert.equal(during[0].props.disabled, true, 'the store busy state must re-render the panel')

  pending.resolve(true)
  assert.equal(await write, 'saved')
  const after = byRole(harness.runtime.tree, 'switch')
  assert.equal(after.length, 1)
  assert.equal(after[0].props.disabled, false, 'the cleared busy state must re-render the panel')
})

test('the panel renders the loading note, the unavailable note, and the rules UI for the three form statuses', async () => {
  const harness = await createBrowserHarness()
  harness.form.snapshot = { status: 'loading' }
  harness.mount()

  assert.match(textOf(harness.runtime.tree), /@loading/)
  assert.doesNotMatch(textOf(harness.runtime.tree), /@unavailable/)
  assert.equal(byClass(harness.runtime.tree, 'pf-card').length, 0)
  assert.equal(byClass(harness.runtime.tree, 'pf-primary').length, 0)

  harness.form.publish({ status: 'unavailable' })
  assert.match(textOf(harness.runtime.tree), /@unavailable/)
  assert.doesNotMatch(textOf(harness.runtime.tree), /@loading/)
  assert.equal(byClass(harness.runtime.tree, 'pf-primary').length, 0)

  harness.form.publish(readySnapshot([{ action: 'replace', section: 'plan:policy', text: 'A new policy block.' }], 2))
  assert.doesNotMatch(textOf(harness.runtime.tree), /@loading/)
  assert.doesNotMatch(textOf(harness.runtime.tree), /@unavailable/)
  assert.equal(byClass(harness.runtime.tree, 'pf-card').length, 1)
  assert.equal(byClass(harness.runtime.tree, 'pf-primary').length, 1)
  assert.match(textOf(harness.runtime.tree), /@heading/)
})

test('saving writes the whole rule array with the revision captured at the first edit', async () => {
  const harness = await createBrowserHarness()
  harness.form.snapshot = readySnapshot(
    [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }],
    5,
  )
  harness.mount()

  const checkboxes = byClass(harness.runtime.tree, 'pf-check')
  assert.equal(checkboxes.length, 1)
  ;(checkboxes[0].props.onChange as (event: unknown) => void)({ target: { checked: false } })

  // Another window publishes a newer revision after the first edit. The draft
  // must keep the fence captured at that edit, not the revision it now sees.
  harness.form.publish(readySnapshot(
    [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }],
    7,
  ))
  assert.equal(harness.form.snapshot.status, 'ready')
  assert.equal(harness.form.snapshot.status === 'ready' ? harness.form.snapshot.revision : -1, 7)

  const save = byClass(harness.runtime.tree, 'pf-primary')
  assert.equal(save.length, 1)
  assert.equal(save[0].props.disabled, false, 'the first edit must make the draft savable')
  ;(save[0].props.onClick as () => void)()
  await drain()

  assert.equal(harness.form.mutations.length, 1)
  assert.equal(
    harness.form.mutations[0].expectedRevision,
    5,
    'the save must use the revision captured at the first edit',
  )
  assert.deepEqual(structuredClone(harness.form.mutations[0].ops), [
    {
      op: 'set',
      path: ['rules'],
      value: [{
        enabled: false,
        action: 'replace',
        section: 'harness:identity',
        text: 'You are a coding assistant.',
        match: 'text',
        find: '',
        flags: '',
        unit: 'text',
        replace: '',
      }],
    },
  ])
})

test('changing the target select reloads the preview for the chosen session and for deployment', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  harness.mount()
  await drain()

  const previewPayloads = (): unknown[] =>
    connection.calls.filter(call => call.endpoint === 'preview').map(call => structuredClone(call.payload))

  const initialSelect = byClass(harness.runtime.tree, 'pf-select')
  assert.equal(initialSelect.length, 1)
  assert.equal(initialSelect[0].props.value, '', 'the panel must start on the deployment option')
  assert.equal(initialSelect[0].props.disabled, false)
  assert.deepEqual(
    previewPayloads(),
    [{ render: 'variables' }],
    'mounting must load the deployment preview once, in variables mode',
  )

  ;(initialSelect[0].props.onChange as (event: unknown) => void)({ target: { value: 'session-1' } })
  await drain()
  assert.deepEqual(
    previewPayloads(),
    [{ render: 'variables' }, { sessionId: 'session-1', render: 'variables' }],
    'choosing a session must ask the store for that session preview',
  )

  const sessionSelect = byClass(harness.runtime.tree, 'pf-select')
  assert.equal(sessionSelect.length, 1)
  assert.equal(sessionSelect[0].props.value, 'session-1')

  ;(sessionSelect[0].props.onChange as (event: unknown) => void)({ target: { value: '' } })
  await drain()
  assert.deepEqual(
    previewPayloads(),
    [{ render: 'variables' }, { sessionId: 'session-1', render: 'variables' }, { render: 'variables' }],
    'going back to the deployment option must ask for the deployment preview',
  )

  const deploymentSelect = byClass(harness.runtime.tree, 'pf-select')
  assert.equal(deploymentSelect.length, 1)
  assert.equal(deploymentSelect[0].props.value, '')
})

test('the preview toolbar stays reachable with Refresh enabled and Copy disabled while the preview is undefined', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  assert.equal(
    harness.face.store.getSnapshot().previewAvailable,
    true,
    'the store must report the Connection service before its first publish',
  )
  harness.mount()
  await drain()

  const loadedCopies = buttonsByText(harness.runtime.tree, '@copyPrompt')
  const loadedRefreshes = buttonsByText(harness.runtime.tree, '@refresh')
  assert.equal(loadedCopies.length, 1, 'exactly one Copy must render while a preview is available')
  assert.equal(loadedRefreshes.length, 1, 'exactly one Refresh must render while a preview is available')
  const loadedCopy = loadedCopies[0]
  const loadedRefresh = loadedRefreshes[0]
  assert.equal(loadedCopy.props.disabled, false, 'Copy must be enabled when rendered text exists')
  assert.equal(loadedRefresh.props.disabled, false, 'Refresh must be enabled while not busy')

  // A failed refresh leaves the preview undefined while Connection still exists.
  connection.failing.add('reset')
  ;(loadedRefresh.props.onClick as () => void)()
  await drain()

  assert.match(textOf(harness.runtime.tree), /reset failed/, 'the failed refresh must report the Host error')
  assert.match(textOf(harness.runtime.tree), /@previewEmpty/, 'a failed refresh must leave the preview undefined')
  const emptyCopies = buttonsByText(harness.runtime.tree, '@copyPrompt')
  const emptyRefreshes = buttonsByText(harness.runtime.tree, '@refresh')
  assert.equal(emptyCopies.length, 1, 'exactly one Copy must remain reachable with no preview')
  assert.equal(emptyRefreshes.length, 1, 'exactly one Refresh must remain reachable with no preview')
  const emptyCopy = emptyCopies[0]
  const emptyRefresh = emptyRefreshes[0]
  assert.equal(emptyCopy.props.disabled, true, 'Copy must be disabled without rendered text')
  assert.equal(emptyRefresh.props.disabled, false, 'Refresh must stay enabled when not busy')
})

test('the preview toolbar is absent when the store reports no Connection service', async () => {
  const harness = await createBrowserHarness()
  assert.equal(harness.connection, undefined, 'this composition deliberately has no Connection service')
  assert.equal(
    harness.face.store.getSnapshot().previewAvailable,
    false,
    'the store must report no preview surface without a Connection service',
  )
  harness.mount()
  await drain()

  assert.match(textOf(harness.runtime.tree), /@previewUnavailable/, 'the panel must keep its preview-unavailable note')
  assert.equal(buttonsByText(harness.runtime.tree, '@copyPrompt').length, 0, 'no Copy button without a preview surface')
  assert.equal(buttonsByText(harness.runtime.tree, '@refresh').length, 0, 'no Refresh button without a preview surface')
})

test('a replace rule still applies when the raw prompt has an unresolved variable, and the preview reports it as left as written', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'plan:policy', text: 'A rule-applied policy.' }])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'You are {{model}}.' },
      { name: 'plan:policy', text: 'Approval policy block.' },
    ],
    contexts: [],
    variables: { model: undefined },
  }

  const assembled = await harness.ctx.systemPrompt.assemble({})
  assert.equal(assembled.sections[0].text, 'You are {{model}}.')
  assert.equal(
    assembled.sections[1].text,
    'A rule-applied policy.',
    'the replace rule must apply instead of reverting to the raw prompt',
  )
  assert.notStrictEqual(assembled.sections, harness.systemPrompt.presentation.sections)

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.scope, 'deployment')
  assert.equal(
    value.rendered.before,
    'You are {{model}}.\n\nApproval policy block.',
    'the untransformed prompt must keep the unresolved reference as written',
  )
  assert.equal(
    value.rendered.after,
    'You are {{model}}.\n\nA rule-applied policy.',
    'the transformed prompt must keep the unresolved reference as written',
  )

  const literal = value.notes.filter(note => note.startsWith('literal-variable:'))
  assert.equal(literal.length, 1, 'the preview must report the left-as-written reference exactly once')
  assert.equal(literal[0], 'literal-variable:{{model}}')
  assert.deepEqual(value.notes.filter(note => note.startsWith('unfilled-variable:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('not-renderable:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
  const policy = value.sections.find(section => section.name === 'plan:policy')
  assert.equal(policy?.after, 'A rule-applied policy.', 'the preview must show the rule applied')
})

test('the preview reports not-renderable when the raw prompt renders but the rules make the result unrenderable', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'harness:identity', text: '{{not_a_registered_variable}}' }])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'You are an AI agent.' },
      { name: 'plan:policy', text: 'Approval policy block.' },
    ],
    contexts: [],
    variables: {},
  }

  const assembled = await harness.ctx.systemPrompt.assemble({})
  assert.equal(
    assembled.sections[0].text,
    'You are an AI agent.',
    'the listener must return the untouched raw prompt',
  )

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  const notRenderable = value.notes.filter(note => note.startsWith('not-renderable:'))
  assert.equal(notRenderable.length, 1, 'the rules are at fault, so exactly one not-renderable note is expected')
  assert.match(notRenderable[0], /unknown prompt variable "\{\{not_a_registered_variable\}\}"/)
  assert.deepEqual(value.notes.filter(note => note.startsWith('unfilled-variable:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
  assert.ok(value.rendered.before.length > 0, 'the raw prompt must render')
  assert.equal(value.rendered.after, value.rendered.before, 'the rules were reverted, so both renders are the raw prompt')
  const identity = value.sections.find(section => section.name === 'harness:identity')
  assert.equal(identity?.after, 'You are an AI agent.')
})

test('the panel renders the left-as-written note as the muted copy, not the red warning', async () => {
  const hostHarness = await createHostContext()
  await loadHost(hostHarness, [{ action: 'replace', section: 'plan:policy', text: 'A rule-applied policy.' }])
  hostHarness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'You are {{model}}.' },
      { name: 'plan:policy', text: 'Approval policy block.' },
    ],
    contexts: [],
    variables: { model: undefined },
  }
  const envelope = await previewHandler(hostHarness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const preview = (envelope as RpcSuccess).value as PreviewValue
  const literal = preview.notes.filter(note => note.startsWith('literal-variable:'))
  assert.equal(literal.length, 1, 'the panel test needs a preview carrying one left-as-written note')
  assert.equal(literal[0], 'literal-variable:{{model}}')

  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.preview = preview
  harness.mount(englishDictionary(harness))
  await drain()

  const literalNotes = byClass(harness.runtime.tree, 'pf-muted')
    .filter(element => textOf(element).startsWith('Left as written:'))
  assert.equal(literalNotes.length, 1, 'the left-as-written note must render exactly once as the muted copy')
  assert.equal(
    textOf(literalNotes[0]),
    'Left as written: {{model}}. This preview does not substitute them; a real request fills registered variables only.',
    'the copy must not promise that a session request fills the references',
  )
  assert.doesNotMatch(textOf(harness.runtime.tree), /a session request fills/)
  assert.equal(byClass(harness.runtime.tree, 'pf-warn').length, 0, 'the left-as-written note must not use the red warning class')
})

test('the panel renders the literal-section note as the muted copy, not the red warning', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.preview = {
    scope: 'deployment',
    sections: [{ name: 'harness:identity', before: 'Malformed {{}}.', after: 'Malformed {{}}.' }],
    rendered: { before: 'Malformed {{}}.', after: 'Malformed {{}}.' },
    notes: ['literal-section:harness:identity'],
  }
  harness.mount(englishDictionary(harness))
  await drain()

  const literalSections = byClass(harness.runtime.tree, 'pf-muted')
    .filter(element => textOf(element).startsWith('Shown as written, not rendered:'))
  assert.equal(literalSections.length, 1, 'the literal-section note must render exactly once as the muted copy')
  assert.equal(
    textOf(literalSections[0]),
    'Shown as written, not rendered: harness:identity.',
  )
  assert.match(textOf(literalSections[0]), /harness:identity/)
  assert.equal(byClass(harness.runtime.tree, 'pf-warn').length, 0, 'the literal-section note must not use the red warning class')
})

test('an unresolved variable in the raw prompt adds no note when the transformed prompt renders', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'harness:identity', text: 'You are a coding agent.' }])
  harness.systemPrompt.presentation = {
    sections: [{ name: 'harness:identity', text: 'You are {{model}}.' }],
    contexts: [],
    variables: { model: undefined },
  }

  const assembled = await harness.ctx.systemPrompt.assemble({})
  assert.equal(assembled.sections[0].text, 'You are a coding agent.')

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.scope, 'deployment')
  assert.equal(
    value.rendered.before,
    'You are {{model}}.',
    'the untransformed prompt keeps the unresolved reference as written',
  )
  assert.equal(value.rendered.after, 'You are a coding agent.', 'the transformed prompt renders')
  assert.deepEqual(value.notes.filter(note => note.startsWith('literal-variable:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('not-renderable:')), [])
  assert.deepEqual(value.notes, [], 'only the transformed render is reported, and it has no reference left')
  const identity = value.sections.find(section => section.name === 'harness:identity')
  assert.equal(identity?.after, 'You are a coding agent.')
})

test('a rule-introduced unknown reference is shown as written when the raw prompt also fails to render', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'harness:identity', text: '{{not_a_registered_variable}}' }])
  harness.systemPrompt.presentation = {
    sections: [{ name: 'harness:identity', text: 'You are {{model}}.' }],
    contexts: [],
    variables: { model: undefined },
  }

  // The raw baseline fails too, so the raw-baseline rule does not fall back; the
  // listener keeps the rules' output and the preview shows the new reference as written.
  const assembled = await harness.ctx.systemPrompt.assemble({})
  assert.equal(assembled.sections[0].text, '{{not_a_registered_variable}}')

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.scope, 'deployment')
  assert.equal(
    value.rendered.before,
    'You are {{model}}.',
    'the untransformed prompt keeps its unresolved reference as written',
  )
  assert.equal(
    value.rendered.after,
    '{{not_a_registered_variable}}',
    'the transformed prompt shows the unknown reference as written',
  )
  const literal = value.notes.filter(note => note.startsWith('literal-variable:'))
  assert.equal(literal.length, 1, 'the transformed render must report its left-as-written reference once')
  assert.equal(literal[0], 'literal-variable:{{not_a_registered_variable}}')
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('not-renderable:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('unfilled-variable:')), [])
  const identity = value.sections.find(section => section.name === 'harness:identity')
  assert.equal(identity?.after, '{{not_a_registered_variable}}')
})

test('two sections with different unresolved references produce one left-as-written note naming both in order', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Model {{model}}.' },
      { name: 'plan:policy', text: 'Provider {{provider}}.' },
    ],
    contexts: [],
    variables: { model: undefined, provider: undefined },
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.rendered.after, 'Model {{model}}.\n\nProvider {{provider}}.', 'both references stay written')
  const literal = value.notes.filter(note => note.startsWith('literal-variable:'))
  assert.equal(literal.length, 1, 'one note must list every reference in section order')
  assert.equal(literal[0], 'literal-variable:{{model}}, {{provider}}')
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
})

test('a single section with two unresolved references keeps both written and names both as left as written', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'rewrite', section: 'harness:identity', find: 'Model', replace: 'Using' }])
  harness.systemPrompt.presentation = {
    sections: [{ name: 'harness:identity', text: 'Model {{model}}, provider {{provider}}.' }],
    contexts: [],
    variables: { model: undefined, provider: undefined },
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.rendered.before, 'Model {{model}}, provider {{provider}}.')
  assert.equal(value.rendered.after, 'Using {{model}}, provider {{provider}}.', 'both references stay written')
  const literal = value.notes.filter(note => note.startsWith('literal-variable:'))
  assert.equal(literal.length, 1, 'one note is still produced')
  assert.equal(
    literal[0],
    'literal-variable:{{model}}, {{provider}}',
    'every unresolved reference in the kept-literal section must be named, in text order',
  )
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
})

test('a literal-mode preview keeps every reference as written and joins sections with a blank line', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'plan:policy', text: 'A rule-applied policy.' }])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'You are {{model}}.' },
      { name: 'plan:policy', text: 'Approval policy block.' },
    ],
    contexts: [],
    variables: { model: undefined },
  }
  const handler = previewHandler(harness)

  const variablesEnvelope = await handler('preview', {}, new AbortController().signal)
  assert.equal(variablesEnvelope.ok, true)
  const variables = (variablesEnvelope as RpcSuccess).value as PreviewValue
  assert.deepEqual(
    variables.notes,
    ['literal-variable:{{model}}'],
    'the same fixture must report the left-as-written reference in variables mode',
  )

  const literalEnvelope = await handler('preview', { render: 'literal' }, new AbortController().signal)
  assert.equal(literalEnvelope.ok, true)
  const literal = (literalEnvelope as RpcSuccess).value as PreviewValue
  assert.equal(
    literal.rendered.before,
    'You are {{model}}.\n\nApproval policy block.',
    'literal mode joins the raw sections with a blank line',
  )
  assert.equal(
    literal.rendered.after,
    'You are {{model}}.\n\nA rule-applied policy.',
    'literal mode substitutes nothing and keeps the reference as written',
  )
  assert.deepEqual(literal.notes.filter(note => note.startsWith('literal-variable:')), [])
  assert.deepEqual(literal.notes.filter(note => note.startsWith('render-error:')), [])
  assert.deepEqual(literal.notes, [], 'literal mode produces no left-as-written note')
  const policy = literal.sections.find(section => section.name === 'plan:policy')
  assert.equal(policy?.after, 'A rule-applied policy.')
})

test('toggling the render-mode switch reloads the preview literally and back', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  harness.mount()
  await drain()

  const previewPayloads = (): unknown[] =>
    connection.calls.filter(call => call.endpoint === 'preview').map(call => structuredClone(call.payload))
  assert.deepEqual(previewPayloads(), [{ render: 'variables' }], 'the panel must start in variables mode')
  assert.match(textOf(harness.runtime.tree), /@renderVariables/, 'the switch must carry the renderVariables label')
  assert.doesNotMatch(textOf(harness.runtime.tree), /@literalMode/)

  const initialToggles = byClass(harness.runtime.tree, 'pf-render-toggle')
  assert.equal(initialToggles.length, 1)
  assert.equal(initialToggles[0].props.checked, true)
  ;(initialToggles[0].props.onChange as (event: unknown) => void)({ target: { checked: false } })
  await drain()

  assert.deepEqual(
    previewPayloads(),
    [{ render: 'variables' }, { render: 'literal' }],
    'turning the switch off must reload the preview in literal mode',
  )
  const literalNotices = byClass(harness.runtime.tree, 'pf-muted').filter(element => textOf(element) === '@literalMode')
  assert.equal(literalNotices.length, 1, 'literal mode must explain itself with the literalMode line')
  const literalToggles = byClass(harness.runtime.tree, 'pf-render-toggle')
  assert.equal(literalToggles.length, 1)
  assert.equal(literalToggles[0].props.checked, false)
  ;(literalToggles[0].props.onChange as (event: unknown) => void)({ target: { checked: true } })
  await drain()

  assert.deepEqual(
    previewPayloads(),
    [{ render: 'variables' }, { render: 'literal' }, { render: 'variables' }],
    'turning the switch back on must reload the preview in variables mode',
  )
  assert.deepEqual(
    byClass(harness.runtime.tree, 'pf-muted').filter(element => textOf(element) === '@literalMode'),
    [],
    'the literalMode line must disappear when variables mode is back',
  )
})

test('the preview lists every unchanged section and never hides the extras', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  const sections = Array.from({ length: 8 }, (_unused, index) => ({
    name: 'section-' + String(index + 1),
    before: 'Text ' + String(index + 1) + '.',
    after: 'Text ' + String(index + 1) + '.',
  }))
  connection.preview = {
    scope: 'deployment',
    sections,
    rendered: { before: 'joined', after: 'joined' },
    notes: [],
  }
  harness.mount()
  await drain()

  const unchanged = byClass(harness.runtime.tree, 'pf-unchanged')
  assert.equal(unchanged.length, sections.length, 'every unchanged section must render, not only the first six')
  for (const section of sections) {
    assert.match(textOf(harness.runtime.tree), new RegExp(section.name))
  }
  assert.doesNotMatch(textOf(harness.runtime.tree), /@moreSections/)
})

test('the status carries the session preset and the target option shows title and preset', async () => {
  const hostHarness = await createHostContext()
  hostHarness.agents.agents.set('session-1', {
    id: 'session-1',
    model: { current: () => ({ provider: 'deepseek', model: 'chat' }) },
    session: { header: { cwd: 'C:/work', agentPreset: 'ptc' } },
  })
  await loadHost(hostHarness, [])

  const statusEnvelope = await previewHandler(hostHarness)('status', {}, new AbortController().signal)
  assert.equal(statusEnvelope.ok, true)
  const status = (statusEnvelope as RpcSuccess).value as StatusValue
  assert.deepEqual(
    status.agents.map(agent => ({ sessionId: agent.sessionId, title: agent.title, preset: agent.preset })),
    [{ sessionId: 'session-1', title: 'C:/work', preset: 'ptc' }],
  )

  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.status = status
  harness.mount()
  await drain()

  const options = elementsOf(harness.runtime.tree).filter(
    element => element.type === 'option' && element.props.value === 'session-1',
  )
  assert.equal(options.length, 1)
  assert.equal(textOf(options[0]), 'C:/work · ptc')
})

test('{{toString}} and an undefined registered variable are both named in section order', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Inherited {{toString}}.' },
      { name: 'plan:policy', text: 'Model {{model}}.' },
    ],
    contexts: [],
    variables: { model: undefined },
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.rendered.after, 'Inherited {{toString}}.\n\nModel {{model}}.', 'both sections keep their references')
  assert.deepEqual(
    value.notes,
    ['literal-variable:{{toString}}, {{model}}'],
    'an inherited name and a registered-but-undefined name must both be named, once, in section order',
  )
  assert.deepEqual(value.notes.filter(note => note.startsWith('literal-section:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
})

test('an unclosed {{ is literal prose and adds no literal-section note', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Unclosed {{ reference.' },
      { name: 'plan:policy', text: 'Policy.' },
    ],
    contexts: [],
    variables: {},
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(
    value.rendered.after,
    'Unclosed {{ reference.\n\nPolicy.',
    'the renderer treats an unclosed {{ as literal prose, so nothing is kept back',
  )
  assert.deepEqual(value.notes, [], 'an unclosed {{ fails no probe, so no literal-section note is produced')
})

test('a malformed reference that names no variable reports literal-section for its section only', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Malformed {{}}.' },
      { name: 'plan:policy', text: 'Policy.' },
    ],
    contexts: [],
    variables: {},
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  assert.equal(value.rendered.after, 'Malformed {{}}.\n\nPolicy.', 'the malformed section is kept as written')
  const literalSections = value.notes.filter(note => note.startsWith('literal-section:'))
  assert.deepEqual(literalSections, ['literal-section:harness:identity'])
  assert.deepEqual(value.notes.filter(note => note.startsWith('literal-variable:')), [])
  assert.deepEqual(value.notes.filter(note => note.startsWith('render-error:')), [])
  const identity = value.sections.find(section => section.name === 'harness:identity')
  assert.equal(identity?.after, 'Malformed {{}}.')
})

test('invalid render modes and session ids are rejected with a message naming both fields', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  const handler = previewHandler(harness)
  const signal = new AbortController().signal
  const cases = [
    { endpoint: 'preview', payload: { render: 'nope' } },
    { endpoint: 'preview', payload: { sessionId: 42 } },
    { endpoint: 'reset', payload: { render: 'nope' } },
  ] as const
  for (const testCase of cases) {
    const envelope = await handler(testCase.endpoint, testCase.payload, signal)
    assert.equal(envelope.ok, false)
    const failure = envelope as RpcFailure
    assert.equal(failure.error.code, 'invalid-payload')
    assert.match(failure.error.message, /sessionId/)
    assert.match(failure.error.message, /render/)
    assert.equal(
      failure.error.message,
      `${testCase.endpoint} expects an optional sessionId string and render 'variables' or 'literal'`,
    )
    assert.deepEqual(failure.error.details, {})
  }
})

test('reset clears the cached assembly and returns the literal-mode value after it rebuilds', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [{ action: 'replace', section: 'plan:policy', text: 'Rule policy.' }])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'You are {{model}}.' },
      { name: 'plan:policy', text: 'Policy.' },
    ],
    contexts: [],
    variables: { model: undefined },
  }
  const handler = previewHandler(harness)
  const signal = (): AbortSignal => new AbortController().signal

  const cachedEnvelope = await handler('preview', {}, signal())
  assert.equal(cachedEnvelope.ok, true)
  const cached = (cachedEnvelope as RpcSuccess).value as PreviewValue
  assert.equal(cached.scope, 'deployment')
  assert.deepEqual(cached.notes, ['literal-variable:{{model}}'])

  // Bypass the listener so the cached entry is no longer the array the preview receives.
  harness.systemPrompt.runWaterfall = false
  const staleEnvelope = await handler('preview', {}, signal())
  assert.equal(staleEnvelope.ok, true)
  const stale = (staleEnvelope as RpcSuccess).value as PreviewValue
  assert.equal(stale.scope, 'superseded', 'the preview before the reset must report the cached assembly')
  assert.ok(stale.notes.some(note => note.startsWith('returned-sections:')))

  // The reset clears the cache before asking for the fresh assembly, which the
  // bypassed listener does not rebuild.
  const clearedEnvelope = await handler('reset', { render: 'literal' }, signal())
  assert.equal(clearedEnvelope.ok, true)
  const cleared = (clearedEnvelope as RpcSuccess).value as PreviewValue
  assert.deepEqual(cleared.notes, ['no-live-assembly'], 'the reset must drop the cached entry')

  harness.systemPrompt.runWaterfall = true
  const literalEnvelope = await handler('reset', { render: 'literal' }, signal())
  assert.equal(literalEnvelope.ok, true)
  const literal = (literalEnvelope as RpcSuccess).value as PreviewValue
  assert.equal(
    literal.rendered.after,
    'You are {{model}}.\n\nRule policy.',
    'literal mode must keep the reference as written',
  )
  assert.deepEqual(literal.notes, [], 'literal mode adds no left-as-written note')

  harness.systemPrompt.runWaterfall = false
  const rebuiltEnvelope = await handler('preview', {}, signal())
  const rebuilt = (rebuiltEnvelope as RpcSuccess).value as PreviewValue
  assert.equal(rebuilt.scope, 'superseded', 'the reset assembly must have rebuilt the cache')
})

test('a session without a preset reports no preset field and a title-only option label', async () => {
  const hostHarness = await createHostContext()
  await loadHost(hostHarness, [])
  const statusEnvelope = await previewHandler(hostHarness)('status', {}, new AbortController().signal)
  assert.equal(statusEnvelope.ok, true)
  const status = (statusEnvelope as RpcSuccess).value as StatusValue
  assert.equal(status.agents.length, 1)
  assert.equal(Object.hasOwn(status.agents[0], 'preset'), false, 'a session without a preset must omit the field')
  assert.equal(status.agents[0].preset, undefined)

  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.status = status
  harness.mount()
  await drain()

  const options = elementsOf(harness.runtime.tree).filter(
    element => element.type === 'option' && element.props.value === 'session-1',
  )
  assert.equal(options.length, 1)
  assert.equal(textOf(options[0]), 'C:/work', 'the option must be the title alone')
  assert.doesNotMatch(textOf(options[0]), / · /)
})

test('the panel shows the absent-section copy for a replace rule whose section is missing', async () => {
  const rule: RuleInput = { action: 'replace', section: 'dsh-context:prompt-prefix', text: 'Configured prefix.' }
  const hostHarness = await createHostContext()
  await loadHost(hostHarness, [rule])
  hostHarness.systemPrompt.presentation = {
    sections: [{ name: 'harness:identity', text: 'You are an agent.' }],
    contexts: [],
    variables: {},
  }
  const previewEnvelope = await previewHandler(hostHarness)('preview', {}, new AbortController().signal)
  assert.equal(previewEnvelope.ok, true)
  const preview = (previewEnvelope as RpcSuccess).value as PreviewValue
  assert.deepEqual(preview.sections.map(section => section.name), ['harness:identity'])

  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  harness.form.snapshot = readySnapshot([rule], 0)
  connection.preview = preview
  harness.mount(englishDictionary(harness))
  await drain()

  const summaries = byClass(harness.runtime.tree, 'pf-summary')
  assert.equal(summaries.length, 1)
  ;(summaries[0].props.onClick as () => void)()

  const results = byClass(harness.runtime.tree, 'pf-result')
  assert.equal(results.length, 1)
  assert.equal(
    textOf(results[0]),
    'No section named dsh-context:prompt-prefix is in this assembly.',
    'the copy must name the missing section',
  )
  assert.equal(byClass(harness.runtime.tree, 'pf-warn').length, 0)
})

test('the panel shows the unchanged copy when the replacement equals the section text', async () => {
  const rule: RuleInput = { action: 'replace', section: 'plan:policy', text: 'Same policy.' }
  const hostHarness = await createHostContext()
  await loadHost(hostHarness, [rule])
  hostHarness.systemPrompt.presentation = {
    sections: [{ name: 'plan:policy', text: 'Same policy.' }],
    contexts: [],
    variables: {},
  }
  const previewEnvelope = await previewHandler(hostHarness)('preview', {}, new AbortController().signal)
  assert.equal(previewEnvelope.ok, true)
  const preview = (previewEnvelope as RpcSuccess).value as PreviewValue
  assert.deepEqual(preview.sections, [{ name: 'plan:policy', before: 'Same policy.', after: 'Same policy.' }])

  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  harness.form.snapshot = readySnapshot([rule], 0)
  connection.preview = preview
  harness.mount(englishDictionary(harness))
  await drain()

  const summaries = byClass(harness.runtime.tree, 'pf-summary')
  assert.equal(summaries.length, 1)
  ;(summaries[0].props.onClick as () => void)()

  const results = byClass(harness.runtime.tree, 'pf-result')
  assert.equal(results.length, 1)
  assert.equal(
    textOf(results[0]),
    'The section already has this text, so nothing changed.',
    'the copy must say the text was already there',
  )
  assert.equal(byClass(harness.runtime.tree, 'pf-warn').length, 0)
})

test('the preview splits the variables-mode render into parts and lists an empty middle section', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Alpha {{model}}.' },
      { name: 'plan:policy', text: '' },
      { name: 'tool:read', text: 'Gamma.' },
    ],
    contexts: [],
    variables: { model: 'deepseek' },
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  const parts = value.rendered.parts
  assert.ok(parts !== undefined, 'the variables-mode preview must carry parts')
  assert.deepEqual(parts, [
    { name: 'harness:identity', text: 'Alpha deepseek.' },
    { name: 'plan:policy', text: '' },
    { name: 'tool:read', text: 'Gamma.' },
  ])
  assert.equal(value.rendered.after, 'Alpha deepseek.\n\nGamma.')
  assert.equal(
    parts.filter(part => part.text !== '').map(part => part.text).join('\n\n'),
    value.rendered.after,
    'joining the non-empty parts must reproduce rendered.after',
  )
})

test('the literal-mode preview keeps the same parts join invariant', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Alpha {{model}}.' },
      { name: 'plan:policy', text: '' },
      { name: 'tool:read', text: 'Gamma.' },
    ],
    contexts: [],
    variables: { model: 'deepseek' },
  }

  const envelope = await previewHandler(harness)('preview', { render: 'literal' }, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  const parts = value.rendered.parts
  assert.ok(parts !== undefined, 'the literal-mode preview must carry parts')
  assert.deepEqual(parts, [
    { name: 'harness:identity', text: 'Alpha {{model}}.' },
    { name: 'plan:policy', text: '' },
    { name: 'tool:read', text: 'Gamma.' },
  ])
  assert.equal(value.rendered.after, 'Alpha {{model}}.\n\nGamma.')
  assert.equal(
    parts.filter(part => part.text !== '').map(part => part.text).join('\n\n'),
    value.rendered.after,
    'the literal-mode parts must join to rendered.after',
  )
})

test('the rendered block labels every part in order and marks an empty part', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.preview = {
    scope: 'deployment',
    sections: [
      { name: 'harness:identity', before: 'Alpha.', after: 'Alpha.' },
      { name: 'plan:policy', before: '', after: '' },
      { name: 'tool:read', before: 'Gamma.', after: 'Gamma.' },
    ],
    rendered: {
      before: '',
      after: 'Alpha.\n\nGamma.',
      parts: [
        { name: 'harness:identity', text: 'Alpha.' },
        { name: 'plan:policy', text: '' },
        { name: 'tool:read', text: 'Gamma.' },
      ],
    },
    notes: [],
  }
  harness.mount(englishDictionary(harness))
  await drain()

  const parts = byClass(harness.runtime.tree, 'pf-render-part')
  assert.equal(parts.length, 3, 'the rendered block must have one labelled part per section')
  const names = parts.map(part => textOf(byClass(part, 'pf-diff-name')[0]))
  assert.deepEqual(names, ['harness:identity', 'plan:policy', 'tool:read'], 'parts must stay in assembly order')

  const emptyPart = parts[1]
  const emptyMarkers = byClass(emptyPart, 'pf-render-empty')
  assert.equal(emptyMarkers.length, 1)
  assert.equal(textOf(emptyMarkers[0]), 'empty section, no text')
  assert.equal(
    elementsOf(emptyPart).filter(element => element.type === 'pre').length,
    0,
    'an empty part must not render a pre with the section text',
  )
  assert.equal(
    elementsOf(parts[0]).filter(element => element.type === 'pre').length,
    1,
    'a non-empty part must render its text in a pre',
  )
})

test('the rendered block badges a changed part and a removed part', async () => {
  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.preview = {
    scope: 'deployment',
    sections: [
      { name: 'harness:identity', before: 'Old alpha.', after: 'New alpha.' },
      { name: 'plan:policy', before: 'Old policy.', after: '' },
      { name: 'tool:read', before: 'Same.', after: 'Same.' },
    ],
    rendered: {
      before: 'Old alpha.\n\nOld policy.\n\nSame.',
      after: 'New alpha.\n\nSame.',
      parts: [
        { name: 'harness:identity', text: 'New alpha.' },
        { name: 'plan:policy', text: '' },
        { name: 'tool:read', text: 'Same.' },
      ],
    },
    notes: [],
  }
  harness.mount(englishDictionary(harness))
  await drain()

  const parts = byClass(harness.runtime.tree, 'pf-render-part')
  assert.equal(parts.length, 3)
  const partNamed = (name: string): ElementNode => {
    const found = parts.find(part => textOf(byClass(part, 'pf-diff-name')[0]) === name)
    assert.ok(found !== undefined, `the rendered block must label the ${name} part`)
    return found
  }

  assert.deepEqual(byClass(partNamed('harness:identity'), 'pf-badge').map(badge => textOf(badge)), ['changed'])
  assert.deepEqual(byClass(partNamed('plan:policy'), 'pf-badge').map(badge => textOf(badge)), ['removed'])
  assert.equal(byClass(partNamed('tool:read'), 'pf-badge').length, 0, 'an unchanged part must carry no badge')
})

test('Copy writes rendered.after instead of the part labels', async () => {
  // The parts deliberately do not join to rendered.after, so a Copy that wrote the
  // part join would be visible instead of matching by coincidence.
  const parts = [
    { name: 'harness:identity', text: 'Alpha.' },
    { name: 'plan:policy', text: 'Gamma.' },
  ]
  const partsJoin = parts.map(part => part.text).join('\n\n')
  assert.equal(partsJoin, 'Alpha.\n\nGamma.')
  assert.notEqual(partsJoin, 'Alpha.\n\nBeta.')

  const harness = await createBrowserHarness({ connection: true })
  const connection = harness.connection
  assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
  connection.preview = {
    scope: 'deployment',
    sections: [
      { name: 'harness:identity', before: 'Alpha.', after: 'Alpha.' },
      { name: 'plan:policy', before: 'Beta.', after: 'Beta.' },
    ],
    rendered: {
      before: '',
      after: 'Alpha.\n\nBeta.',
      parts,
    },
    notes: [],
  }
  harness.mount()
  await drain()

  const copies = buttonsByText(harness.runtime.tree, '@copyPrompt')
  assert.equal(copies.length, 1)
  assert.equal(copies[0].props.disabled, false)
  ;(copies[0].props.onClick as () => void)()
  await drain()

  assert.deepEqual(
    harness.clipboardWrites,
    ['Alpha.\n\nBeta.'],
    'Copy must write rendered.after, not the part join',
  )
})

test('a preview without a parts split renders one unlabelled pre with the after text', async () => {
  const cases: { label: string; parts: readonly { name: string; text: string }[] | undefined }[] = [
    { label: 'missing parts', parts: undefined },
    { label: 'empty parts', parts: [] },
  ]
  for (const testCase of cases) {
    const harness = await createBrowserHarness({ connection: true })
    const connection = harness.connection
    assert.ok(connection !== undefined, 'the harness must load the stub Connection service')
    const rendered = testCase.parts === undefined
      ? { before: '', after: 'Alpha.' }
      : { before: '', after: 'Alpha.', parts: testCase.parts }
    connection.preview = { scope: 'deployment', sections: [], rendered, notes: [] }
    harness.mount()
    await drain()

    const renderBlocks = byClass(harness.runtime.tree, 'pf-render')
    assert.equal(renderBlocks.length, 1, `${testCase.label}: the rendered block must render once`)
    const renderBlock = renderBlocks[0]
    assert.equal(
      byClass(renderBlock, 'pf-render-part').length,
      0,
      `${testCase.label}: an unsplit preview must not invent part labels`,
    )
    assert.equal(
      byClass(renderBlock, 'pf-diff-name').length,
      0,
      `${testCase.label}: an unsplit preview must have no section name`,
    )
    const pres = elementsOf(renderBlock).filter(element => element.type === 'pre')
    assert.equal(pres.length, 1, `${testCase.label}: the text must render exactly once`)
    assert.equal(textOf(pres[0]), 'Alpha.')
    assert.match(String(pres[0].props.className), /pf-pre/)
  }
})

test('the parts join holds with an interpolate:false section and a kept-literal section', async () => {
  const harness = await createHostContext()
  await loadHost(harness, [])
  harness.systemPrompt.presentation = {
    sections: [
      { name: 'harness:identity', text: 'Fixed literal.', interpolate: false },
      { name: 'plan:policy', text: 'Model {{model}}.' },
      { name: 'tool:read', text: 'Gamma.' },
    ],
    contexts: [],
    variables: { model: undefined },
  }

  const envelope = await previewHandler(harness)('preview', {}, new AbortController().signal)
  assert.equal(envelope.ok, true)
  const value = (envelope as RpcSuccess).value as PreviewValue
  const parts = value.rendered.parts
  assert.ok(parts !== undefined, 'the preview must split the rendered prompt')
  assert.deepEqual(parts, [
    { name: 'harness:identity', text: 'Fixed literal.' },
    { name: 'plan:policy', text: 'Model {{model}}.' },
    { name: 'tool:read', text: 'Gamma.' },
  ])
  const kept = parts.find(part => part.name === 'plan:policy')
  assert.equal(kept?.text, 'Model {{model}}.', 'the failed probe must leave the raw section text in its part')
  assert.equal(value.rendered.after, 'Fixed literal.\n\nModel {{model}}.\n\nGamma.')
  assert.equal(
    parts.filter(part => part.text !== '').map(part => part.text).join('\n\n'),
    value.rendered.after,
    'the parts join must still reproduce rendered.after with the special sections',
  )
})


