/**
 * Prompt fragments: Host half.
 *
 * Listens to the system-prompt assembly waterfall, applies the configured rule
 * list to the section text, and returns the transformed presentation. The same
 * listener records the pre- and post-transform presentation so the settings
 * page can show a before/after preview through the Connection RPC channel.
 *
 * Rules never touch tools, runtime contexts, or variables. When the transformed
 * text cannot be rendered (a rule introduced an unknown `{{variable}}`), the
 * listener returns the untransformed presentation instead of failing every
 * request.
 */
import z from '@deepseek-ai/schemastery'
import { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import type { AssembleContext, PromptAssembly, PromptPresentation, SystemPrompt } from '@deepseek-ai/dsh-system-prompt'
import { assembleContextFor } from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { ResolvedToolSet, ToolsService } from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-tools'
import { GLOBAL_SCOPE_KEY, LIMITS, RPC_CHANNEL } from './constants.ts'
import { applyRules, validateRules } from './rules.ts'
import type { RuleInput, RuleOutcome, RuleStatus } from './rules.ts'

/** The declaration-merged Cordis context this plugin runs in. */
export type HostContext = ConstructorParameters<typeof SystemPrompt>[0]

/** A configuration value that can change without remounting the plugin. */
export interface Live<T> {
  get(): T
}

/** The live values the plugin reads. */
export interface PluginConfig {
  enabled: Live<boolean>
  rules: Live<readonly RuleInput[]>
}

/** The subset of the settings service used to claim this bundle's page. */
export interface SettingsPresentationService {
  configure(presentation: { auto?: boolean }, owner?: unknown): () => void
}

/** One Connection RPC endpoint registration. */
export interface HostConnectionRpc {
  handle(channel: string, handler: RpcHandler): () => Promise<void>
}

/** The Host Connection service; absent in headless compositions. */
export interface HostConnectionService {
  rpc: HostConnectionRpc
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Settings presentation policy; declared here because the bundle does not depend on dsh-settings. */
    settings: SettingsPresentationService
    /** Host Connection service; declared here because the bundle does not depend on dsh-connection. */
    connection: HostConnectionService
  }
}

/** One endpoint failure envelope; `details` is required by the browser's parser. */
interface RpcFailure {
  readonly ok: false
  readonly error: {
    readonly code: string
    readonly message: string
    readonly details: Record<string, unknown>
  }
}

/** One endpoint success envelope. */
interface RpcSuccess<T> {
  readonly ok: true
  readonly value: T
}

type RpcResult<T> = RpcSuccess<T> | RpcFailure

/** Decoded endpoint handler. */
type RpcHandler = (endpoint: string, payload: unknown, signal: AbortSignal) => Promise<RpcResult<unknown>>

/** One rule's outcome plus any render failure that made the listener fall back. */
interface TransformReport {
  readonly rules: readonly RuleOutcome[]
  renderError?: { message: string; section?: string }
}

/** What the listener returned and why. */
interface Outcome {
  readonly assembly: PromptPresentation
  readonly report?: TransformReport
}

/** One assembly kept for the preview. */
interface CacheEntry {
  readonly raw: PromptPresentation
  readonly outcome: Outcome
}

/** One section of the preview diff. */
interface PreviewSection {
  readonly name: string
  readonly before: string
  readonly after: string
}

/** One section's own text in the rendered prompt, in assembly order. */
interface RenderedPart {
  readonly name: string
  /** The rendered text of this section; empty when the section contributes nothing. */
  readonly text: string
}

/** The preview endpoint's value. */
interface PreviewValue {
  readonly scope: 'agent' | 'deployment' | 'superseded' | 'unobserved'
  readonly sections: PreviewSection[]
  readonly rendered: {
    readonly before: string
    readonly after: string
    /**
     * The after render split by section, so the page can label each fragment.
     * Joining the non-empty texts with a blank line reproduces `after` exactly;
     * empty sections appear here with empty text and no characters in `after`.
     */
    readonly parts: RenderedPart[]
  }
  readonly notes: string[]
}

/** The status endpoint's value. */
interface StatusValue {
  readonly enabled: boolean
  readonly ruleCount: number
  readonly errors: { index: number; message: string }[]
  readonly agents: {
    readonly sessionId: string
    readonly title: string
    /** The agent preset this session was composed from, when the deployment composes per session. */
    readonly preset?: string
    readonly applied: { index: number; hits: number; status: RuleStatus }[]
  }[]
}

/** How the preview turns sections into text. */
type RenderMode = 'variables' | 'literal'

/** The default: substitute every prompt variable the assembly can fill. */
const RENDER_VARIABLES: RenderMode = 'variables'

/** The preview request after validation. */
interface PreviewRequest {
  readonly sessionId?: string
  readonly render: RenderMode
}

/** The live agent registry, read through `ctx.get` so a composition without it still serves the page. */
interface AgentRegistryLike {
  list(): Agent[]
  get(id: string): Agent | undefined
}

/** The session title service, read through `ctx.get` because it is optional. */
interface SessionTitleLike {
  get(session: unknown): { title: string } | undefined
}

/** Endpoint failure carrying its own error code. */
class EndpointError extends Error {
  readonly code: string

  constructor(code: string, message: string) {
    super(message)
    this.name = 'EndpointError'
    this.code = code
  }
}

/** Notes the preview sends as data; the page owns their copy. */
const NOTE_NO_LIVE_ASSEMBLY = 'no-live-assembly'
const NOTE_RETURNED_SECTIONS = 'returned-sections:'
const NOTE_NOT_RENDERABLE = 'not-renderable:'
const NOTE_RENDER_ERROR = 'render-error:'
/** References this assembly cannot fill, kept in the rendered text as written. */
const NOTE_LITERAL_VARIABLE = 'literal-variable:'
/** Sections kept as written that named no single reference, such as malformed text. */
const NOTE_LITERAL_SECTION = 'literal-section:'
/** One reference as the renderer writes it inside its failure message. */
const REFERENCE_IN_TEXT = /\{\{[^}]+\}\}/g

/** The thrown interpolation message names its section in quotes. */
const SECTION_IN_MESSAGE = /section "([^"]+)"/

/**
 * Render a presentation. The waterfall payload carries no tool declarations
 * and `renderPrompt` never reads them, so the bundle supplies an empty list
 * rather than reinterpret a value through a cast.
 * @param presentation Presentation to render.
 * @returns The rendered prompt text.
 */
function renderPresentation(presentation: PromptPresentation): string {
  return renderPrompt({ ...presentation, tools: [] })
}

/**
 * Render a presentation and report the failure instead of throwing.
 * @param presentation Presentation to render.
 * @returns The failure message, or undefined when the presentation renders.
 */
function renderFailure(presentation: PromptPresentation): string | undefined {
  try {
    renderPresentation(presentation)
    return undefined
  } catch (error) {
    return errorMessage(error)
  }
}

/** @returns The error's message. */
function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Apply the rules and guard the result by rendering it.
 * @param raw The presentation this listener received from `next()`.
 * @param rules Configured rules.
 * @returns The transformed presentation, or `raw` when rendering throws.
 */
function transformOrFallBack(raw: PromptPresentation, rules: readonly RuleInput[]): Outcome {
  const applied = applyRules(raw.sections, rules)
  const assembly: PromptPresentation = { ...raw, sections: applied.sections }
  const report: TransformReport = { rules: applied.report }
  const failure = renderFailure(assembly)
  if (failure === undefined) return { assembly, report }
  // The rules can only be blamed for a prompt that rendered before they ran.
  // An assembly with a registered variable this scope cannot fill, such as
  // `{{model}}` outside a request, fails untouched too; applying the rules to the
  // section text is still exact, and the preview says which reference is unfilled.
  if (renderFailure(raw) !== undefined) return { assembly, report }
  const section = SECTION_IN_MESSAGE.exec(failure)?.[1]
  report.renderError = section === undefined ? { message: failure } : { message: failure, section }
  return { assembly: raw, report }
}

/** @returns The cache key for one assembly context. */
function keyOf(context: AssembleContext): unknown {
  return context.agent?.id ?? context.scope ?? GLOBAL_SCOPE_KEY
}

/**
 * Store one assembly and evict the oldest key past the cache bound.
 * @param cache Assembly cache.
 * @param key Scope key.
 * @param entry Entry to store.
 */
function remember(cache: Map<unknown, CacheEntry>, key: unknown, entry: CacheEntry): void {
  // Re-insert so the entry counts as the newest for eviction order.
  cache.delete(key)
  cache.set(key, entry)
  while (cache.size > LIMITS.cacheEntries) {
    const oldest = cache.keys().next()
    if (oldest.done === true) break
    cache.delete(oldest.value)
  }
}

/** @returns A mandatory-details failure envelope. */
function failure(code: string, message: string): RpcFailure {
  return { ok: false, error: { code, message, details: {} } }
}

/** @returns A success envelope. */
function success<T>(value: T): RpcSuccess<T> {
  return { ok: true, value }
}

/**
 * Validate the optional preview payload.
 * @param payload RPC payload.
 * @returns The parsed request, or undefined when it is malformed.
 */
function parsePreviewRequest(payload: unknown): PreviewRequest | undefined {
  if (payload === undefined || payload === null) return { render: RENDER_VARIABLES }
  if (typeof payload !== 'object' || Array.isArray(payload)) return undefined
  const record = payload as Record<string, unknown>
  const sessionId = record.sessionId
  if (sessionId !== undefined && (typeof sessionId !== 'string' || sessionId === '')) return undefined
  const render = record.render
  if (render !== undefined && render !== 'variables' && render !== 'literal') return undefined
  return {
    ...(sessionId === undefined ? {} : { sessionId }),
    render: render === 'literal' ? 'literal' : RENDER_VARIABLES,
  }
}

/** One render attempt: its text, its per-section split, the references and sections kept as written, and any residual failure. */
interface RenderResult {
  readonly text: string
  readonly parts: RenderedPart[]
  readonly literal: string[]
  readonly unnamed: string[]
  readonly failure?: string
}

/**
 * Render a presentation, keeping any section whose references this assembly
 * cannot fill as written instead of failing the whole prompt.
 *
 * The renderer interpolates every section and throws on the first reference it
 * cannot resolve. `interpolate: false` is the renderer's own way to preserve
 * literal text, so each failing section is marked that way and the final call is
 * still theirs: the join and the empty-section filtering are not reimplemented
 * here.
 * @param presentation Presentation to render.
 * @returns The rendered text, the references left as written, and any failure the final render still hit.
 */
function renderWithLiterals(presentation: PromptPresentation): RenderResult {
  const literal = new Set<string>()
  const unnamed: string[] = []
  // The renderer maps each section on its own and joins the non-empty results, so
  // rendering one section yields exactly that section's slice of the prompt. That
  // is how the page gets boundaries without a second interpolation.
  const parts: RenderedPart[] = []
  const sections = presentation.sections.map((section) => {
    if (section.interpolate === false) {
      parts.push({ name: section.name, text: section.text })
      return section
    }
    const attempt = renderSection(presentation, section)
    if (attempt.failure === undefined) {
      parts.push({ name: section.name, text: attempt.text })
      return section
    }
    // The section is kept literal. Name every reference in it this assembly
    // cannot fill, not only the one the renderer reached before throwing: a
    // section can hold several. The membership test matches the renderer's own:
    // `Object.hasOwn` first, so an inherited name such as `toString` counts as
    // unregistered, and a registered name with no value here still counts.
    let named = 0
    for (const match of section.text.matchAll(REFERENCE_IN_TEXT)) {
      const name = match[0].slice(2, -2)
      if (Object.hasOwn(presentation.variables, name) && presentation.variables[name] !== undefined) continue
      literal.add(match[0])
      named += 1
    }
    // Malformed text fails the probe without naming any reference; report the
    // section instead of leaving the reader with no explanation.
    if (named === 0) unnamed.push(section.name)
    parts.push({ name: section.name, text: section.text })
    return { ...section, interpolate: false }
  })
  try {
    return {
      text: renderPresentation({ ...presentation, sections }),
      parts,
      literal: [...literal],
      unnamed,
    }
  } catch (error) {
    // The invariant is "non-empty parts join to text"; both sides are empty here.
    return { text: '', parts: [], literal: [...literal], unnamed, failure: errorMessage(error) }
  }
}

/**
 * Render one section on its own with the same variables.
 * @param presentation Presentation the section belongs to.
 * @param section Section to render.
 * @returns The section's rendered text, or the failure message.
 */
function renderSection(
  presentation: PromptPresentation,
  section: PromptPresentation['sections'][number],
): { text: string; failure?: undefined } | { text?: undefined; failure: string } {
  try {
    return { text: renderPresentation({ ...presentation, sections: [section] }) }
  } catch (error) {
    return { failure: errorMessage(error) }
  }
}

/**
 * Join the section text without substituting any prompt variable.
 * @param presentation Presentation to render.
 * @returns The section text, blank-line separated, and no kept references.
 */
function joinSections(presentation: PromptPresentation): RenderResult {
  return {
    text: presentation.sections.map(section => section.text).filter(text => text.length > 0).join('\n\n'),
    parts: presentation.sections.map(section => ({ name: section.name, text: section.text })),
    literal: [],
    unnamed: [],
  }
}

/**
 * Build the RPC handler that serves status, preview, and reset.
 * @param ctx Host context.
 * @param config Live plugin config.
 * @param cache Assembly cache owned by this plugin instance.
 * @returns The Connection RPC handler.
 */
function createRpcHandler(
  ctx: HostContext,
  config: PluginConfig,
  cache: Map<unknown, CacheEntry>,
): RpcHandler {
  const enabled = (): boolean => config.enabled.get() !== false

  const statusOf = (): StatusValue => {
    const registry = ctx.get('agents') as AgentRegistryLike | undefined
    const titles = ctx.get('sessionTitle') as SessionTitleLike | undefined
    const agents = registry?.list() ?? []
    // Report the configured list even while the plugin is off, so the page can
    // show why a rule would fail before the user enables it.
    const configured = config.rules.get()
    const rules = Array.isArray(configured) ? configured : []
    return {
      enabled: enabled(),
      ruleCount: rules.length,
      errors: validateRules(rules),
      agents: agents.map((agent) => {
        const report = cache.get(agent.id)?.outcome.report
        const title = titles?.get(agent.session)?.title
          ?? agent.session.header.cwd
          ?? agent.id
        return {
          sessionId: agent.id,
          title,
          // Durable session metadata: the preset decides the scoped sections and
          // tools, so the page can say which agent type a target shows.
          ...(agent.session.header.agentPreset === undefined
            ? {}
            : { preset: agent.session.header.agentPreset }),
          applied: (report?.rules ?? []).map(rule => ({
            index: rule.index,
            hits: rule.hits,
            status: rule.status,
          })),
        }
      }),
    }
  }

  const describe = (
    assembly: PromptAssembly,
    key: unknown,
    scope: 'agent' | 'deployment',
    mode: RenderMode,
  ): PreviewValue => {
    const entry = cache.get(key)
    if (entry === undefined) {
      return {
        // A caller that named a session must not be told "deployment".
        scope: scope === 'agent' ? 'unobserved' : 'deployment',
        sections: [],
        rendered: { before: '', after: '', parts: [] },
        notes: [NOTE_NO_LIVE_ASSEMBLY],
      }
    }
    // The returned array is the array this plugin last returned, unless a
    // complete section was restored or a later listener replaced the prompt.
    if (entry.outcome.assembly.sections !== assembly.sections) {
      return {
        scope: 'superseded',
        sections: [],
        rendered: { before: '', after: '', parts: [] },
        notes: [NOTE_RETURNED_SECTIONS + assembly.sections.map(section => section.name).join(', ')],
      }
    }
    const notes: string[] = []
    const renderError = entry.outcome.report?.renderError
    if (renderError !== undefined) notes.push(NOTE_NOT_RENDERABLE + renderError.message)
    const after = new Map(entry.outcome.assembly.sections.map(section => [section.name, section.text]))
    // Substituting keeps a reference this assembly cannot fill as written, so the
    // page shows the prompt text instead of nothing. The page only displays the
    // transformed prompt's render, so only that one is reported. The literal mode
    // joins the section text and substitutes nothing.
    const render = mode === 'literal' ? joinSections : renderWithLiterals
    const renderedBefore = render(entry.raw)
    const renderedAfter = render(entry.outcome.assembly)
    if (renderedAfter.literal.length > 0) notes.push(NOTE_LITERAL_VARIABLE + renderedAfter.literal.join(', '))
    if (renderedAfter.unnamed.length > 0) notes.push(NOTE_LITERAL_SECTION + renderedAfter.unnamed.join(', '))
    if (renderedAfter.failure !== undefined) notes.push(NOTE_RENDER_ERROR + renderedAfter.failure)
    return {
      scope,
      sections: entry.raw.sections.map(section => ({
        name: section.name,
        before: section.text,
        after: after.get(section.name) ?? section.text,
      })),
      rendered: { before: renderedBefore.text, after: renderedAfter.text, parts: renderedAfter.parts },
      notes,
    }
  }

  const previewOf = async (request: PreviewRequest, signal: AbortSignal): Promise<PreviewValue> => {
    if (request.sessionId !== undefined) {
      const registry = ctx.get('agents') as AgentRegistryLike | undefined
      const agent = registry?.get(request.sessionId)
      if (agent === undefined) {
        throw new EndpointError('agent-not-found', `agent "${request.sessionId}" is not live`)
      }
      const selection = agent.model.current()
      if (selection === undefined) {
        throw new EndpointError('no-model-selection', `agent "${request.sessionId}" has no provider/model selection`)
      }
      // Read through `get`: `tools` is not in `inject`, so the listener still
      // applies rules in a composition with no tool registry.
      const tools: ToolsService | undefined = ctx.get('tools')
      if (tools === undefined) {
        throw new EndpointError('tools-unavailable', 'the Host has no tool service, so a session preview cannot resolve the step tool set')
      }
      const toolSet: ResolvedToolSet = await tools.resolve({ agent, modelSelection: selection, signal })
      let assembly: PromptAssembly
      try {
        assembly = await ctx.systemPrompt.assemble({
          ...assembleContextFor(agent, signal),
          modelSelection: selection,
          toolSet,
        })
      } finally {
        toolSet.dispose()
      }
      return describe(assembly, agent.id, 'agent', request.render)
    }
    const assembly = await ctx.systemPrompt.assemble({ signal })
    return describe(assembly, GLOBAL_SCOPE_KEY, 'deployment', request.render)
  }

  return async (endpoint, payload, signal) => {
    // The Connection handler always supplies a signal; a direct caller may not.
    const abort = signal ?? new AbortController().signal
    try {
      if (endpoint === 'status') return success(statusOf())
      if (endpoint === 'preview') {
        const request = parsePreviewRequest(payload)
        if (request === undefined) return failure('invalid-payload', "preview expects an optional sessionId string and render 'variables' or 'literal'")
        return success(await previewOf(request, abort))
      }
      if (endpoint === 'reset') {
        const request = parsePreviewRequest(payload)
        if (request === undefined) return failure('invalid-payload', "reset expects an optional sessionId string and render 'variables' or 'literal'")
        cache.clear()
        return success(await previewOf(request, abort))
      }
      return failure('unknown-endpoint', `unknown endpoint "${endpoint}"`)
    } catch (error) {
      if (error instanceof EndpointError) return failure(error.code, error.message)
      return failure('internal', errorMessage(error))
    }
  }
}

/**
 * Register the waterfall listener, the preview channel, and this bundle's
 * settings presentation policy.
 * @param ctx Host plugin context; `systemPrompt` is required by `inject`.
 * @param config Live plugin config.
 */
export function apply(ctx: HostContext, config: PluginConfig): void {
  const cache = new Map<unknown, CacheEntry>()
  // Section arrays this listener created. A listener that re-enters assembly
  // (such as dsh-ptc-plus) runs this listener inside its own call, so the outer
  // pass receives an array this listener already transformed and must not
  // transform it again.
  const produced = new WeakSet<PromptPresentation['sections']>()
  const readRules = (): readonly RuleInput[] => {
    if (config.enabled.get() === false) return []
    const rules = config.rules.get()
    return Array.isArray(rules) ? rules : []
  }

  const listener = async (
    _assembly: PromptPresentation,
    context: AssembleContext,
    next: () => Promise<PromptPresentation>,
  ): Promise<PromptPresentation> => {
    const raw = await next()
    if (produced.has(raw.sections)) return raw
    const rules = readRules()
    const outcome: Outcome = rules.length === 0 ? { assembly: raw } : transformOrFallBack(raw, rules)
    if (outcome.assembly.sections !== raw.sections) produced.add(outcome.assembly.sections)
    remember(cache, keyOf(context), { raw, outcome })
    return outcome.assembly
  }

  ctx.on('system-prompt/assemble', listener, { prepend: true })
  ctx.on('agent/disposed', (payload: { agent: Agent }) => {
    cache.delete(payload.agent.id)
  })

  // Claim the bundle's own Plugins page: no schema-generated duplicate.
  ctx.inject(['settings'], (child) => {
    child.effect(
      () => child.settings.configure({ auto: false }, ctx.fiber),
      'prompt-fragments: settings presentation',
    )
  })

  // The preview is optional: a composition without Connection serves no page preview.
  ctx.inject(['connection'], (child) => {
    const handler = createRpcHandler(ctx, config, cache)
    child.effect(() => {
      const dispose = child.connection.rpc.handle(RPC_CHANNEL, handler)
      return () => { void dispose() }
    }, 'prompt-fragments: preview RPC')
  })
}

/** Service required before the waterfall listener can be useful. */
export const inject = ['systemPrompt']

/** The rule list schema. Only the two top-level fields are live-editable. */
const Rule = z.object({
  enabled: z.boolean().default(true),
  action: z.union(['replace', 'rewrite']).default('replace'),
  section: z.string().default(''),
  text: z.string().default(''),
  match: z.union(['text', 'regex']).default('text'),
  find: z.string().default(''),
  flags: z.string().pattern(/^[ims]*$/).default(''),
  unit: z.union(['text', 'block', 'section']).default('text'),
  replace: z.string().default(''),
})

/** Plugin config; `rules` ships empty so a fresh install changes no prompt text. */
export const Config = z.object({
  enabled: z.boolean().default(true).volatile(),
  rules: z.array(Rule).default([]).volatile(),
})
