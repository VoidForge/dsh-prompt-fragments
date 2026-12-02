/**
 * Package identity and fixed limits shared by the Host half, the browser half,
 * and the manifest. Kept in one module so a rename cannot drift between
 * `package.json`, `cordis.patch.yml`, and the code.
 */
/** Package name; also the key the browser half registers its page under. */
export declare const PACKAGE_NAME = "@local/dsh-prompt-fragments";
/** Profile entry id from `cordis.patch.yml`; also the settings namespace of the bundle. */
export declare const ENTRY_ID = "prompt-fragments";
/** Absolute Connection RPC channel the browser half calls. */
export declare const RPC_CHANNEL = "/prompt-fragments";
/** Client locale namespace carrying the page copy. */
export declare const LOCALE_NS = "promptFragments";
/** Cache key used when an assembly has neither an agent nor a scope. */
export declare const GLOBAL_SCOPE_KEY = "@global";
/** Fixed bounds. They are protocol and resource invariants, not user settings. */
export declare const LIMITS: Readonly<{
    /** Assemblies kept for the preview; the oldest entry is evicted past this. */
    cacheEntries: 32;
}>;
