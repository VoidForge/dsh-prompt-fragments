/**
 * Host-half tests for prompt fragments.
 *
 * A full DSH app is not available here, so these tests drive the real
 * `apply()` with the subset of the Cordis context the code touches: `on`,
 * `inject`, `effect`, `get`, `fiber`, plus `systemPrompt` and `tools` for
 * the preview path. The waterfall listener and the Connection RPC handler are
 * captured exactly as `apply()` registers them and then invoked with
 * fabricated presentations, so every assertion runs the shipped code.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { apply } from '../src/index.ts'
import type { HostContext, PluginConfig } from '../src/index.ts'
import { RPC_CHANNEL } from '../src/constants.ts'
import type { RuleInput } from '../src/rules.ts'
import type { AssembleContext, PromptAssembly, PromptPresentation } from '@deepseek-ai/dsh-system-prompt'

/** The listener shape `apply()` registers on `system-prompt/assemble`. */
type AssembleListener = (
  presentation: PromptPresentation,
  context: AssembleContext,
  next: () => Promise<PromptPresentation>,
) => Promise<PromptPresentation>

/** One captured entry from `ctx.on`. */
interface ListenerRegistration {
  readonly event: string
  readonly listener: unknown
  readonly options: { prepend?: boolean } | undefined
}

/** One RPC failure envelope, as the browser parses it. */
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

/** The fields this test reads from the preview endpoint value. */
interface PreviewValue {
  readonly scope: 'agent' | 'deployment' | 'superseded'
  readonly sections: { name: string; before: string; after: string }[]
  readonly rendered: {
    readonly before: string
    readonly after: string
    readonly parts?: readonly { name: string; text: string }[]
  }
  readonly notes: string[]
}

type RpcHandler = (endpoint: string, payload: unknown, signal: AbortSignal) => Promise<RpcEnvelope>

/** The context members the bundle actually calls, plus the two preview services. */
interface FakeContext {
  readonly fiber: unknown
  on(event: string, listener: unknown, options?: { prepend?: boolean }): () => void
  inject(dependencies: readonly string[], callback: (child: FakeContext) => void): () => void
  effect(execute: () => (() => void) | void, label?: string): () => void
  get(name: string): unknown
  systemPrompt: { assemble(context: AssembleContext): Promise<PromptAssembly> }
  tools: { resolve(args: unknown): Promise<{ dispose(): void }> }
  settings?: { configure(presentation: { auto?: boolean }, owner?: unknown): () => void }
  connection?: { rpc: { handle(channel: string, handler: unknown): () => Promise<void> } }
}

interface HarnessOptions {
  readonly enabled?: boolean
  readonly rules?: readonly RuleInput[]
  readonly assemble?: (context: AssembleContext) => Promise<PromptAssembly>
}

interface Harness {
  readonly ctx: FakeContext
  readonly listeners: ListenerRegistration[]
  readonly handler: RpcHandler
}

/**
 * Apply the real Host half to a fake context and capture its registrations.
 * @param options Live config values and the optional assembly stub.
 * @returns The fake context, captured listeners, and the RPC handler.
 */
function createHarness(options: HarnessOptions = {}): Harness {
  const listeners: ListenerRegistration[] = []
  const handlers = new Map<string, unknown>()
  const state = { enabled: options.enabled ?? true, rules: options.rules ?? [] }
  const assemble: (context: AssembleContext) => Promise<PromptAssembly> = options.assemble
    ?? (async () => { throw new Error('systemPrompt.assemble was not stubbed for this test') })
  const settings = { configure: (_presentation: { auto?: boolean }) => () => {} }
  const connection = {
    rpc: {
      handle(channel: string, handler: unknown): () => Promise<void> {
        handlers.set(channel, handler)
        return async () => {}
      },
    },
  }
  const ctx: FakeContext = {
    fiber: {},
    on(event, listener, onOptions) {
      listeners.push({ event, listener, options: onOptions })
      return () => {}
    },
    inject(_dependencies, callback) {
      callback({ ...ctx, settings, connection })
      return () => {}
    },
    effect(execute) {
      const dispose = execute()
      return typeof dispose === 'function' ? dispose : () => {}
    },
    get(_name) {
      return undefined
    },
    systemPrompt: { assemble },
    tools: { resolve: async () => ({ dispose: () => {} }) },
  }
  const config: PluginConfig = {
    enabled: { get: () => state.enabled },
    rules: { get: () => state.rules },
  }
  apply(ctx as unknown as HostContext, config)
  const handler = handlers.get(RPC_CHANNEL)
  assert.ok(handler !== undefined, `apply() must register an RPC handler on ${RPC_CHANNEL}`)
  return { ctx, listeners, handler: handler as RpcHandler }
}

/** @returns One fabricated presentation. */
function presentation(...items: { name: string; text: string }[]): PromptPresentation {
  return { sections: items, contexts: [], variables: {} }
}

/** @returns The captured assemble listener, failing when it is absent. */
function assembleListener(harness: Harness): ListenerRegistration {
  const registration = harness.listeners.find(entry => entry.event === 'system-prompt/assemble')
  assert.ok(registration !== undefined, 'apply() must register a system-prompt/assemble listener')
  return registration
}

/** @returns The listener result for a fabricated waterfall. */
async function callListener(
  harness: Harness,
  incoming: PromptPresentation,
  raw: PromptPresentation,
): Promise<PromptPresentation> {
  const listener = assembleListener(harness).listener as AssembleListener
  return listener(incoming, {}, async () => raw)
}

/** @returns The failure envelope, failing when the handler succeeded. */
function failureOf(envelope: RpcEnvelope): RpcFailure {
  assert.equal(envelope.ok, false, 'expected a failure envelope')
  return envelope as RpcFailure
}

/** @returns The success value cast to the caller's shape. */
function valueOf<T>(envelope: RpcEnvelope): T {
  assert.equal(envelope.ok, true, 'expected a success envelope')
  return (envelope as RpcSuccess).value as T
}

test('apply registers a prepended assemble listener that returns the assembly unchanged with no rules', async () => {
  const harness = createHarness({ rules: [] })
  const registration = assembleListener(harness)
  assert.equal(registration.event, 'system-prompt/assemble')
  assert.equal(registration.options?.prepend, true, 'the listener must be prepended')

  const incoming = presentation()
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'plan:policy', text: 'Approval policy block.' },
  )
  let nextCalls = 0
  const listener = registration.listener as AssembleListener
  const result = await listener(incoming, {}, async () => {
    nextCalls += 1
    return raw
  })
  assert.equal(nextCalls, 1, 'the listener must run the rest of the waterfall')
  assert.strictEqual(result, raw, 'with no rules the listener returns the assembly the waterfall produced')
})

test('the listener applies the configured rules and returns the transformed presentation', async () => {
  const harness = createHarness({
    rules: [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }],
  })
  const incoming = presentation()
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'plan:policy', text: 'Approval policy block.' },
  )
  const result = await callListener(harness, incoming, raw)
  assert.notStrictEqual(result, raw)
  assert.notStrictEqual(result.sections, raw.sections)
  assert.deepEqual(result.sections.map(item => item.name), ['harness:identity', 'plan:policy'])
  assert.equal(result.sections[0].text, 'You are a coding assistant.')
  assert.equal(result.sections[1].text, 'Approval policy block.')
  assert.equal(
    raw.sections[0].text,
    'You are an AI agent powered by DeepSeek Harness.',
    'the received assembly must not be mutated',
  )
})

test('the listener falls back to the untransformed assembly when a rule makes the result unrenderable', async () => {
  const harness = createHarness({
    rules: [{ action: 'replace', section: 'harness:identity', text: '{{not_a_registered_variable}}' }],
  })
  const incoming = presentation()
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
  )
  // A throw here fails the test; the shipped listener must swallow the render error.
  const result = await callListener(harness, incoming, raw)
  assert.strictEqual(result, raw, 'an unrenderable transform must return the received assembly itself')
  assert.equal(result.sections[0].text, 'You are an AI agent powered by DeepSeek Harness.')
})

test('every RPC failure envelope carries a details object', async () => {
  const harness = createHarness({ rules: [] })
  const signal = new AbortController().signal
  const cases = [
    { endpoint: 'no-such-endpoint', payload: undefined, code: 'unknown-endpoint' },
    { endpoint: 'preview', payload: { sessionId: 42 }, code: 'invalid-payload' },
    { endpoint: 'preview', payload: undefined, code: 'internal' },
  ] as const
  for (const testCase of cases) {
    const failure = failureOf(await harness.handler(testCase.endpoint, testCase.payload, signal))
    assert.equal(failure.error.code, testCase.code, `${testCase.endpoint} failure code`)
    assert.equal(typeof failure.error.message, 'string')
    assert.equal(typeof failure.error.details, 'object', 'details must be present')
    assert.notStrictEqual(failure.error.details, null)
    assert.equal(Array.isArray(failure.error.details), false, 'details must be an object, not an array')
    assert.deepEqual(failure.error.details, {})
  }
})

test('the preview reports superseded when the assembled sections are not the array this plugin returned', async () => {
  const harness = createHarness({
    rules: [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }],
  })
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'plan:policy', text: 'Approval policy block.' },
  )
  const transformed = await callListener(harness, presentation(), raw)
  const signal = new AbortController().signal

  // The registry's fast path hands back the very array the listener returned.
  harness.ctx.systemPrompt.assemble = async () => ({ ...transformed, tools: [] })
  const live = valueOf<PreviewValue>(await harness.handler('preview', undefined, signal))
  assert.equal(live.scope, 'deployment')
  assert.deepEqual(live.sections, [
    {
      name: 'harness:identity',
      before: 'You are an AI agent powered by DeepSeek Harness.',
      after: 'You are a coding assistant.',
    },
    { name: 'plan:policy', before: 'Approval policy block.', after: 'Approval policy block.' },
  ])

  // A restored complete section (or a later listener) substitutes another array.
  harness.ctx.systemPrompt.assemble = async () => ({
    ...transformed,
    sections: [...transformed.sections],
    tools: [],
  })
  const superseded = valueOf<PreviewValue>(await harness.handler('preview', undefined, signal))
  assert.equal(superseded.scope, 'superseded')
  assert.deepEqual(superseded.sections, [], 'a superseded preview must not present a before/after diff')
  assert.deepEqual(superseded.rendered, { before: '', after: '', parts: [] })
  assert.ok(superseded.notes.some(note => note.startsWith('returned-sections:')))
})

test('a disabled plugin leaves the prompt untouched', async () => {
  const harness = createHarness({
    enabled: false,
    rules: [{ action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' }],
  })
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'plan:policy', text: 'Approval policy block.' },
  )
  const result = await callListener(harness, presentation(), raw)
  assert.strictEqual(result, raw, 'a disabled plugin must return the received assembly itself')
})

test('a rule that matches nothing leaves the prompt untouched', async () => {
  const harness = createHarness({
    rules: [{ action: 'replace', section: 'deployment:persona-prefix', text: 'Replacement text.' }],
  })
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
    { name: 'plan:policy', text: 'Approval policy block.' },
  )
  const result = await callListener(harness, presentation(), raw)
  assert.deepEqual(result.sections, raw.sections)
  assert.equal(result.sections[0].text, 'You are an AI agent powered by DeepSeek Harness.')
  assert.equal(result.sections[1].text, 'Approval policy block.')
})

test('an empty rule list returns the identical assembly object', async () => {
  const harness = createHarness({ rules: [] })
  const raw = presentation(
    { name: 'harness:identity', text: 'You are an AI agent powered by DeepSeek Harness.' },
  )
  const result = await callListener(harness, presentation(), raw)
  assert.strictEqual(result, raw)
})
