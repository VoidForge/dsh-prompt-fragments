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
import z from '@deepseek-ai/schemastery';
import type { SystemPrompt } from '@deepseek-ai/dsh-system-prompt';
import type { RuleInput } from './rules.ts';
/** The declaration-merged Cordis context this plugin runs in. */
export type HostContext = ConstructorParameters<typeof SystemPrompt>[0];
/** A configuration value that can change without remounting the plugin. */
export interface Live<T> {
    get(): T;
}
/** The live values the plugin reads. */
export interface PluginConfig {
    enabled: Live<boolean>;
    rules: Live<readonly RuleInput[]>;
}
/** The subset of the settings service used to claim this bundle's page. */
export interface SettingsPresentationService {
    configure(presentation: {
        auto?: boolean;
    }, owner?: unknown): () => void;
}
/** One Connection RPC endpoint registration. */
export interface HostConnectionRpc {
    handle(channel: string, handler: RpcHandler): () => Promise<void>;
}
/** The Host Connection service; absent in headless compositions. */
export interface HostConnectionService {
    rpc: HostConnectionRpc;
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        /** Settings presentation policy; declared here because the bundle does not depend on dsh-settings. */
        settings: SettingsPresentationService;
        /** Host Connection service; declared here because the bundle does not depend on dsh-connection. */
        connection: HostConnectionService;
    }
}
/** One endpoint failure envelope; `details` is required by the browser's parser. */
interface RpcFailure {
    readonly ok: false;
    readonly error: {
        readonly code: string;
        readonly message: string;
        readonly details: Record<string, unknown>;
    };
}
/** One endpoint success envelope. */
interface RpcSuccess<T> {
    readonly ok: true;
    readonly value: T;
}
type RpcResult<T> = RpcSuccess<T> | RpcFailure;
/** Decoded endpoint handler. */
type RpcHandler = (endpoint: string, payload: unknown, signal: AbortSignal) => Promise<RpcResult<unknown>>;
/**
 * Register the waterfall listener, the preview channel, and this bundle's
 * settings presentation policy.
 * @param ctx Host plugin context; `systemPrompt` is required by `inject`.
 * @param config Live plugin config.
 */
export declare function apply(ctx: HostContext, config: PluginConfig): void;
/** Service required before the waterfall listener can be useful. */
export declare const inject: string[];
/** Plugin config; `rules` ships empty so a fresh install changes no prompt text. */
export declare const Config: z<Schemastery.ObjectS<NoInfer<{
    enabled: z<boolean, boolean, "volatile-defined">;
    rules: z<NoInfer<({
        enabled?: boolean | null | undefined;
        action?: "replace" | "rewrite" | null | undefined;
        section?: string | null | undefined;
        text?: string | null | undefined;
        match?: "text" | "regex" | null | undefined;
        find?: string | null | undefined;
        flags?: string | null | undefined;
        unit?: "text" | "block" | "section" | null | undefined;
        replace?: string | null | undefined;
    } & import("@deepseek-ai/cosmokit").Dict)[]>, NoInfer<Schemastery.ObjectT<NoInfer<{
        enabled: z<boolean, boolean, "defined">;
        action: z<"replace" | "rewrite", "replace" | "rewrite", "defined">;
        section: z<string, string, "defined">;
        text: z<string, string, "defined">;
        match: z<"text" | "regex", "text" | "regex", "defined">;
        find: z<string, string, "defined">;
        flags: z<string, string, "defined">;
        unit: z<"text" | "block" | "section", "text" | "block" | "section", "defined">;
        replace: z<string, string, "defined">;
    }>>[]>, "volatile-defined">;
}>>, Schemastery.ObjectT<NoInfer<{
    enabled: z<boolean, boolean, "volatile-defined">;
    rules: z<NoInfer<({
        enabled?: boolean | null | undefined;
        action?: "replace" | "rewrite" | null | undefined;
        section?: string | null | undefined;
        text?: string | null | undefined;
        match?: "text" | "regex" | null | undefined;
        find?: string | null | undefined;
        flags?: string | null | undefined;
        unit?: "text" | "block" | "section" | null | undefined;
        replace?: string | null | undefined;
    } & import("@deepseek-ai/cosmokit").Dict)[]>, NoInfer<Schemastery.ObjectT<NoInfer<{
        enabled: z<boolean, boolean, "defined">;
        action: z<"replace" | "rewrite", "replace" | "rewrite", "defined">;
        section: z<string, string, "defined">;
        text: z<string, string, "defined">;
        match: z<"text" | "regex", "text" | "regex", "defined">;
        find: z<string, string, "defined">;
        flags: z<string, string, "defined">;
        unit: z<"text" | "block" | "section", "text" | "block" | "section", "defined">;
        replace: z<string, string, "defined">;
    }>>[]>, "volatile-defined">;
}>>, "plain">;
export {};
