/**
 * Pure rule transform for prompt fragments.
 *
 * This module has no DSH, React, or DOM import, so the transform can run under
 * Node's type stripping without a running app. The Host listener, the settings
 * page's per-card result, and the unit tests all call the same functions.
 *
 * A rule either replaces a whole named section (`replace`) or edits matched
 * spans inside one (`rewrite`). Rules apply in array order, each to the output
 * of the previous one. `applyRules` never mutates the array or the section
 * objects it receives: a changed section is copied, and unchanged sections keep
 * their identity.
 */
/** What a rule does. */
export type RuleAction = 'replace' | 'rewrite';
/** How a rewrite rule locates its matches. */
export type RuleMatch = 'text' | 'regex';
/** Which span a rewrite rule replaces for each match. */
export type RuleUnit = 'text' | 'block' | 'section';
/**
 * Per-rule result of one transform pass.
 *
 * `absent` and `unchanged` used to be folded into `no-match`, which read as "the
 * section is not in this assembly" even when the section was there and already
 * held the text the rule asked for.
 */
export type RuleStatus = 'applied' | 'no-match' | 'absent' | 'unchanged' | 'invalid';
/**
 * One configured rule, as read from the plugin config. Every field is optional
 * because a config can be written outside the page or the schema.
 */
export interface RuleInput {
    readonly enabled?: boolean;
    readonly action?: string;
    readonly section?: string;
    readonly text?: string;
    readonly match?: string;
    readonly find?: string;
    readonly flags?: string;
    readonly unit?: string;
    readonly replace?: string;
}
/** The section shape the transform needs from an assembled prompt. */
export interface PromptSectionLike {
    name: string;
    text: string;
    interpolate?: boolean;
}
/** One rule's outcome, reported by index because a rule has no id. */
export interface RuleOutcome {
    readonly index: number;
    readonly status: RuleStatus;
    readonly hits: number;
    readonly error?: string;
}
/** One rule list's report, parallel to the configured array. */
export interface RulesResult<S extends PromptSectionLike> {
    readonly sections: S[];
    readonly report: RuleOutcome[];
}
/** One validation problem, by rule index. */
export interface RuleProblem {
    readonly index: number;
    readonly message: string;
}
/**
 * Apply an ordered rule list to an assembly's sections.
 * @param sections Sections of the presentation; not mutated.
 * @param rules Configured rules in application order.
 * @returns The transformed sections and one report entry per rule.
 */
export declare function applyRules<S extends PromptSectionLike>(sections: readonly S[], rules: readonly RuleInput[]): RulesResult<S>;
/**
 * Check every enabled rule without an assembly, for the page's problems list.
 * @param rules Configured rules in application order.
 * @returns One entry per invalid rule.
 */
export declare function validateRules(rules: readonly RuleInput[]): RuleProblem[];
