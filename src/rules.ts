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
export type RuleAction = 'replace' | 'rewrite'

/** How a rewrite rule locates its matches. */
export type RuleMatch = 'text' | 'regex'

/** Which span a rewrite rule replaces for each match. */
export type RuleUnit = 'text' | 'block' | 'section'

/**
 * Per-rule result of one transform pass.
 *
 * `absent` and `unchanged` used to be folded into `no-match`, which read as "the
 * section is not in this assembly" even when the section was there and already
 * held the text the rule asked for.
 */
export type RuleStatus = 'applied' | 'no-match' | 'absent' | 'unchanged' | 'invalid'

/**
 * One configured rule, as read from the plugin config. Every field is optional
 * because a config can be written outside the page or the schema.
 */
export interface RuleInput {
  readonly enabled?: boolean
  readonly action?: string
  readonly section?: string
  readonly text?: string
  readonly match?: string
  readonly find?: string
  readonly flags?: string
  readonly unit?: string
  readonly replace?: string
}

/** The section shape the transform needs from an assembled prompt. */
export interface PromptSectionLike {
  name: string
  text: string
  interpolate?: boolean
}

/** One rule's outcome, reported by index because a rule has no id. */
export interface RuleOutcome {
  readonly index: number
  readonly status: RuleStatus
  readonly hits: number
  readonly error?: string
}

/** One rule list's report, parallel to the configured array. */
export interface RulesResult<S extends PromptSectionLike> {
  readonly sections: S[]
  readonly report: RuleOutcome[]
}

/** One validation problem, by rule index. */
export interface RuleProblem {
  readonly index: number
  readonly message: string
}

const FLAG_PATTERN = /^[ims]*$/

const ACTIONS: readonly string[] = ['replace', 'rewrite']
const MATCHES: readonly string[] = ['text', 'regex']
const UNITS: readonly string[] = ['text', 'block', 'section']

/** A rule whose optional fields have been resolved and whose regex, if any, compiles. */
interface PreparedRule {
  readonly action: RuleAction
  readonly section: string
  readonly text: string
  readonly match: RuleMatch
  readonly find: string
  readonly unit: RuleUnit
  readonly replace: string
  readonly regex: RegExp | undefined
}

type Preparation =
  | { readonly ok: true; readonly rule: PreparedRule }
  | { readonly ok: false; readonly message: string }

/** One located match, as character offsets. */
interface Span {
  readonly start: number
  readonly end: number
}

function text(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function includes(list: readonly string[], value: string): boolean {
  return list.includes(value)
}

/**
 * Resolve a configured rule and validate the fields its action needs.
 * @param input Configured rule.
 * @returns The prepared rule, or the reason it cannot run.
 */
function prepare(input: RuleInput): Preparation {
  // Absent fields take the schema defaults; a present value outside its union is invalid.
  const action = input.action === undefined ? 'replace' : text(input.action)
  if (!includes(ACTIONS, action)) {
    return { ok: false, message: `unknown action "${action}" (expected replace or rewrite)` }
  }
  const section = text(input.section)
  if (action === 'replace') {
    if (section === '') return { ok: false, message: 'a replace rule needs a section name' }
    return {
      ok: true,
      rule: {
        action: 'replace',
        section,
        text: text(input.text),
        match: 'text',
        find: '',
        unit: 'text',
        replace: '',
        regex: undefined,
      },
    }
  }
  const find = text(input.find)
  if (find === '') return { ok: false, message: 'a rewrite rule needs text to find' }
  const match = input.match === undefined ? 'text' : text(input.match)
  if (!includes(MATCHES, match)) {
    return { ok: false, message: `unknown match mode "${match}" (expected text or regex)` }
  }
  const unit = input.unit === undefined ? 'text' : text(input.unit)
  if (!includes(UNITS, unit)) {
    return { ok: false, message: `unknown unit "${unit}" (expected text, block, or section)` }
  }
  let regex: RegExp | undefined
  if (match === 'regex') {
    const flags = text(input.flags)
    if (!FLAG_PATTERN.test(flags)) {
      return { ok: false, message: `unsupported regular expression flags "${flags}" (only i, m, and s are allowed)` }
    }
    try {
      // The scan owns the global flag; a user-supplied g or y would break it.
      regex = new RegExp(find, `${flags}g`)
    } catch (error) {
      return { ok: false, message: errorMessage(error) }
    }
  }
  return {
    ok: true,
    rule: {
      action: 'rewrite',
      section,
      text: '',
      match: match as RuleMatch,
      find,
      unit: unit as RuleUnit,
      replace: text(input.replace),
      regex,
    },
  }
}

/**
 * Locate the first match at or after one position.
 * @param source Text to search.
 * @param rule Prepared rewrite rule.
 * @param from Index to start at.
 * @returns The match offsets, or undefined when nothing matches.
 */
function findFrom(source: string, rule: PreparedRule, from: number): Span | undefined {
  if (rule.regex === undefined) {
    const index = source.indexOf(rule.find, from)
    return index < 0 ? undefined : { start: index, end: index + rule.find.length }
  }
  rule.regex.lastIndex = from
  const match = rule.regex.exec(source)
  return match === null ? undefined : { start: match.index, end: match.index + match[0].length }
}

/**
 * Locate the blank-line separated block around one match. The span covers the
 * block's text only: it starts at the section start or just after the preceding
 * blank line, ends at the next blank line or the section end, and its own
 * leading and trailing line breaks are trimmed.
 * @param source Section text.
 * @param matchStart Offset where the match begins.
 * @param matchEnd Offset where the match ends.
 * @returns The block's offsets.
 */
function blockSpan(source: string, matchStart: number, matchEnd: number): Span {
  const separatorBefore = source.slice(0, matchStart).lastIndexOf('\n\n')
  let start = separatorBefore < 0 ? 0 : separatorBefore + 2
  let end = source.indexOf('\n\n', matchEnd)
  if (end < 0) end = source.length
  if (end < start) end = start
  while (start < end && source.charCodeAt(start) === 10) start += 1
  while (end > start && source.charCodeAt(end - 1) === 10) end -= 1
  return { start, end }
}

/**
 * Replace one span with rule text.
 * @param source Section text.
 * @param span Offsets to replace.
 * @param replacement Rule replacement, never empty here.
 * @returns The rewritten text.
 */
function replaceSpan(source: string, span: Span, replacement: string): string {
  return source.slice(0, span.start) + replacement + source.slice(span.end)
}

/**
 * Delete a block and its adjacent blank-line separator. A following separator
 * run is consumed whole; the preceding one is normalized to at most one blank
 * line, or dropped when the deleted block was last. A section that opens with
 * blank lines keeps them.
 * @param source Section text.
 * @param span Block offsets.
 * @returns The rewritten text.
 */
function deleteBlock(source: string, span: Span): string {
  const before = source.slice(0, span.start)
  const after = source.slice(span.end)
  const following = /^\n*/.exec(after)?.[0] ?? ''
  const preceding = /\n*$/.exec(before)?.[0] ?? ''
  const beforeContent = before.slice(0, before.length - preceding.length)
  if (following.length > 0) {
    const afterContent = after.slice(following.length)
    // The block was the last one: its trailing run goes with it.
    if (afterContent.length === 0) return beforeContent
    // The section's own leading blank lines stay when no block precedes them.
    if (beforeContent.length === 0) return before + afterContent
    return beforeContent + '\n\n' + afterContent
  }
  // No following run: the block was last, so the preceding run goes too.
  return beforeContent
}

/**
 * Apply one rewrite rule to one section.
 * @param source Section text.
 * @param rule Prepared rewrite rule.
 * @returns The new text and hit count, or undefined when nothing matched.
 */
function rewriteSection(source: string, rule: PreparedRule): { text: string; hits: number } | undefined {
  const first = findFrom(source, rule, 0)
  if (first === undefined) return undefined
  if (rule.unit === 'section') return { text: rule.replace, hits: 1 }
  if (rule.unit === 'block') {
    const span = blockSpan(source, first.start, first.end)
    return {
      text: rule.replace === '' ? deleteBlock(source, span) : replaceSpan(source, span, rule.replace),
      hits: 1,
    }
  }
  // unit 'text': replace every non-overlapping match in the text as it stands.
  let current = source
  let hits = 0
  let cursor = 0
  while (cursor <= current.length) {
    const match = findFrom(current, rule, cursor)
    if (match === undefined) break
    current = replaceSpan(current, match, rule.replace)
    hits += 1
    // Resume after the replacement, never after the matched text: a replacement
    // that contains the find text must not match its own output. A zero-length
    // match advances one extra character so an empty pattern cannot loop.
    cursor = match.start + rule.replace.length + (match.end === match.start ? 1 : 0)
  }
  return hits === 0 ? undefined : { text: current, hits }
}

/**
 * Apply one prepared rule across the section list.
 * @param sections Sections to transform; the array and its objects are not mutated.
 * @param rule Prepared rule.
 * @returns A new array and the number of replacements made.
 */
function applyOne<S extends PromptSectionLike>(
  sections: readonly S[],
  rule: PreparedRule,
): { sections: S[]; hits: number; matched: number } {
  let hits = 0
  let matched = 0
  const next = sections.map((section): S => {
    if (rule.section !== '' && section.name !== rule.section) return section
    matched += 1
    if (rule.action === 'replace') {
      // Setting the same text changes nothing, so it is not an applied hit.
      if (section.text === rule.text) return section
      hits += 1
      return { ...section, text: rule.text }
    }
    const rewritten = rewriteSection(section.text, rule)
    if (rewritten === undefined) return section
    hits += rewritten.hits
    return { ...section, text: rewritten.text }
  })
  return { sections: next, hits, matched }
}

/**
 * Apply an ordered rule list to an assembly's sections.
 * @param sections Sections of the presentation; not mutated.
 * @param rules Configured rules in application order.
 * @returns The transformed sections and one report entry per rule.
 */
export function applyRules<S extends PromptSectionLike>(
  sections: readonly S[],
  rules: readonly RuleInput[],
): RulesResult<S> {
  let current: S[] = [...sections]
  const report: RuleOutcome[] = []
  rules.forEach((input, index) => {
    if (input.enabled === false) {
      report.push({ index, status: 'no-match', hits: 0 })
      return
    }
    const prepared = prepare(input)
    if (!prepared.ok) {
      report.push({ index, status: 'invalid', hits: 0, error: prepared.message })
      return
    }
    const applied = applyOne(current, prepared.rule)
    current = applied.sections
    // Three different facts used to arrive as one message: the filter matched
    // nothing, a replace found the section already holding its text, or a
    // rewrite found no occurrence of its Find.
    const status: RuleStatus = applied.hits > 0
      ? 'applied'
      : applied.matched === 0
        ? 'absent'
        : prepared.rule.action === 'replace'
          ? 'unchanged'
          : 'no-match'
    report.push({ index, status, hits: applied.hits })
  })
  return { sections: current, report }
}

/**
 * Check every enabled rule without an assembly, for the page's problems list.
 * @param rules Configured rules in application order.
 * @returns One entry per invalid rule.
 */
export function validateRules(rules: readonly RuleInput[]): RuleProblem[] {
  const problems: RuleProblem[] = []
  rules.forEach((input, index) => {
    if (input.enabled === false) return
    const prepared = prepare(input)
    if (!prepared.ok) problems.push({ index, message: prepared.message })
  })
  return problems
}
