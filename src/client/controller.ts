/**
 * Page state for the bundle's Plugins page.
 *
 * The shared configuration form owns the accepted values and publishes them
 * through `getSnapshot`/`subscribe`. This module keeps the rest of the page's
 * state, the Host status and preview read over the Connection RPC, in a store of
 * the same shape, so the panel reads both the same way it reads the form.
 */
import { RPC_CHANNEL } from '../constants.ts'
import type { RuleInput, RuleStatus } from '../rules.ts'

/** Cleanup callback returned by a client subscription. */
export type Disposable = () => void

/** One rule as the page edits it; every field is concrete. */
export interface RuleDraft {
  enabled: boolean
  action: 'replace' | 'rewrite'
  section: string
  text: string
  match: 'text' | 'regex'
  find: string
  flags: string
  unit: 'text' | 'block' | 'section'
  replace: string
}

/** One rule's applied result for a live agent, as the Host reports it. */
export interface AgentApplied {
  readonly index: number
  readonly hits: number
  readonly status: RuleStatus
}

/** How the Host turns the assembly into rendered text. */
export type RenderMode = 'variables' | 'literal'

/** One live agent in the preview target list. */
export interface StatusAgent {
  readonly sessionId: string
  readonly title: string
  /** The agent preset the session was composed from, when the deployment composes per session. */
  readonly preset?: string
  readonly applied: AgentApplied[]
}

/** The status endpoint's value. */
export interface StatusValue {
  readonly enabled: boolean
  readonly ruleCount: number
  readonly errors: { index: number; message: string }[]
  readonly agents: StatusAgent[]
}

/** One section of the preview diff. */
export interface PreviewSection {
  readonly name: string
  readonly before: string
  readonly after: string
}

/** The preview endpoint's value. */
export interface PreviewValue {
  readonly scope: 'agent' | 'deployment' | 'superseded' | 'unobserved'
  readonly sections: PreviewSection[]
  readonly rendered: {
    readonly before: string
    readonly after: string
    /**
     * The after render split by section, in assembly order, empty sections
     * included. Optional so an older Host that sent only `after` still shows its
     * text instead of failing to render the section.
     */
    readonly parts?: readonly PreviewPart[]
  }
  readonly notes: string[]
}

/** One section's own slice of the rendered prompt. */
export interface PreviewPart {
  readonly name: string
  readonly text: string
}

/** The snapshot the panel reads for everything the form does not own. */
export interface StoreSnapshot {
  readonly busy: boolean
  /** Last transport or Host diagnostic; raw text from the Host, never page copy. */
  readonly message: string | undefined
  readonly status: StatusValue | undefined
  readonly preview: PreviewValue | undefined
  /** Whether the Connection service exists, so the preview can be fetched. */
  readonly previewAvailable: boolean
}

/** Result of one write. */
export type WriteOutcome = 'saved' | 'refused' | 'failed'

/** One path-addressed settings write. */
export interface SettingsOp {
  readonly op: 'set'
  readonly path: readonly string[]
  readonly value: unknown
}

/** The accepted values the form projects. */
export interface ConfigValue {
  readonly enabled?: boolean
  readonly rules?: readonly RuleInput[]
}

/** The shared configuration form face this bundle uses. */
export interface ConfigForm {
  getSnapshot(): {
    readonly status: 'loading' | 'ready' | 'unavailable'
    readonly value?: ConfigValue
    readonly revision?: number
    readonly writable?: boolean
  }
  subscribe(listener: () => void): Disposable
  mutate(ops: readonly SettingsOp[], expectedRevision?: number): Promise<boolean>
  set(field: string, value: unknown): Promise<boolean>
}

/** The browser context members the store reads. */
export interface StoreContext {
  get(name: string): unknown
}

/** The page's non-form state. */
export interface Store {
  getSnapshot(): StoreSnapshot
  subscribe(listener: () => void): Disposable
  loadPreview(sessionId?: string, render?: RenderMode): Promise<void>
  refreshPreview(sessionId?: string, render?: RenderMode): Promise<void>
  setEnabled(value: boolean): Promise<WriteOutcome>
  saveRules(rules: readonly RuleInput[], expectedRevision: number | undefined): Promise<WriteOutcome>
}

/** One endpoint failure envelope, as the browser parses it. */
interface RpcFailure {
  readonly ok: false
  readonly error: { readonly code: string; readonly message: string; readonly details: Record<string, unknown> }
}

/** One endpoint success envelope. */
interface RpcSuccess<T> {
  readonly ok: true
  readonly value: T
}

type RpcResult<T> = RpcSuccess<T> | RpcFailure

/** The browser Connection service face. */
interface ConnectionService {
  rpc: {
    call(channel: string, endpoint: string, payload: unknown, signal?: AbortSignal): Promise<RpcResult<unknown>>
  }
}

/** @returns The error's message. */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Normalize one configured rule into the concrete shape the page edits.
 * @param rule Configured rule.
 * @returns A complete draft rule.
 */
export function draftRule(rule: RuleInput): RuleDraft {
  return {
    enabled: rule.enabled !== false,
    action: rule.action === 'rewrite' ? 'rewrite' : 'replace',
    section: typeof rule.section === 'string' ? rule.section : '',
    text: typeof rule.text === 'string' ? rule.text : '',
    match: rule.match === 'regex' ? 'regex' : 'text',
    find: typeof rule.find === 'string' ? rule.find : '',
    flags: typeof rule.flags === 'string' ? rule.flags : '',
    unit: rule.unit === 'block' || rule.unit === 'section' ? rule.unit : 'text',
    replace: typeof rule.replace === 'string' ? rule.replace : '',
  }
}

/**
 * Create the page store.
 * @param ctx Browser context.
 * @param form The shared form for this bundle's entry.
 * @returns The store.
 */
export function createStore(ctx: StoreContext, form: ConfigForm): Store {
  const listeners = new Set<() => void>()
  let busyCount = 0

  const connectionOf = (): ConnectionService | undefined =>
    ctx.get('connection') as ConnectionService | undefined

  // The first paint decides copy and controls from this flag, so it starts from
  // the composition rather than from the first publish.
  let state: StoreSnapshot = {
    busy: false,
    message: undefined,
    status: undefined,
    preview: undefined,
    previewAvailable: connectionOf() !== undefined,
  }

  const publish = (patch: Partial<StoreSnapshot>): void => {
    state = { ...state, ...patch, previewAvailable: connectionOf() !== undefined }
    for (const listener of [...listeners]) listener()
  }

  const begin = (): void => {
    busyCount += 1
    publish({ busy: true })
  }

  const end = (): void => {
    busyCount -= 1
    if (busyCount <= 0) {
      busyCount = 0
      publish({ busy: false })
    }
  }

  const call = async <T>(endpoint: string, payload: unknown): Promise<T> => {
    const connection = connectionOf()
    // Callers check this first; the token is a diagnostic, not page copy.
    if (connection === undefined) throw new Error('connection-unavailable')
    const result = await connection.rpc.call(RPC_CHANNEL, endpoint, payload)
    if (!result.ok) throw new Error(result.error.message)
    return result.value as T
  }

  const refreshStatus = async (): Promise<void> => {
    // Without Connection the page keeps its preview-unavailable notice; a Host
    // error would overwrite it with a red diagnostic in a valid composition.
    if (connectionOf() === undefined) {
      publish({ status: undefined, message: undefined })
      return
    }
    begin()
    try {
      const value = await call<StatusValue>('status', {})
      publish({ status: value, message: undefined })
    } catch (error) {
      publish({ message: errorMessage(error) })
    } finally {
      end()
    }
  }

  const load = async (
    endpoint: 'preview' | 'reset',
    sessionId: string | undefined,
    render: RenderMode,
  ): Promise<void> => {
    if (connectionOf() === undefined) {
      publish({ preview: undefined })
      return
    }
    begin()
    try {
      const value = await call<PreviewValue>(endpoint, {
        ...(sessionId === undefined ? {} : { sessionId }),
        render,
      })
      publish({ preview: value, message: undefined })
    } catch (error) {
      publish({ preview: undefined, message: errorMessage(error) })
    } finally {
      end()
    }
  }

  const write = async (operation: () => Promise<boolean>): Promise<WriteOutcome> => {
    begin()
    try {
      const accepted = await operation()
      return accepted ? 'saved' : 'refused'
    } catch (error) {
      publish({ message: errorMessage(error) })
      return 'failed'
    } finally {
      end()
    }
  }

  return {
    getSnapshot: () => state,
    subscribe(listener) {
      // Every time the page opens, refresh the target list; the slot can mount
      // and unmount several times over one plugin instance.
      const first = listeners.size === 0
      listeners.add(listener)
      if (first) void refreshStatus()
      return () => { listeners.delete(listener) }
    },
    loadPreview(sessionId, render = 'variables') {
      return load('preview', sessionId, render)
    },
    refreshPreview(sessionId, render = 'variables') {
      return load('reset', sessionId, render)
    },
    async setEnabled(value) {
      const outcome = await write(() => form.set('enabled', value))
      if (outcome === 'saved') await refreshStatus()
      return outcome
    },
    async saveRules(rules, expectedRevision) {
      const outcome = await write(() => form.mutate([{ op: 'set', path: ['rules'], value: rules }], expectedRevision))
      if (outcome === 'saved') await refreshStatus()
      return outcome
    },
  }
}
