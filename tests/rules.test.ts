/**
 * Pure transform tests for prompt fragments.
 *
 * These import `src/rules.ts` directly: the transform has no DSH, React, or
 * DOM import, so the whole rule surface runs under Node's type stripping. The
 * Host listener and the settings page call the same functions; the Host half is
 * covered separately by `host.test.ts`, and the built browser half by
 * `classic-script.test.ts`.
 */
import test from 'node:test'
import assert from 'node:assert/strict'

import { applyRules } from '../src/rules.ts'
import type { PromptSectionLike } from '../src/rules.ts'

/** @returns One fabricated prompt section. */
function section(name: string, text: string): PromptSectionLike {
  return { name, text }
}

/** @returns A fresh three-section fixture in assembly order. */
function sections(): PromptSectionLike[] {
  return [
    section('harness:identity', 'You are an AI agent powered by DeepSeek Harness.'),
    section('plan:policy', 'Approval policy block.'),
    section('tool:read', 'Read files.'),
  ]
}

/** @returns The text of one named section, failing when it is absent. */
function textOf(list: readonly PromptSectionLike[], name: string): string {
  const found = list.find(item => item.name === name)
  assert.ok(found !== undefined, `section "${name}" is missing`)
  return found.text
}

test('replace swaps one named section and leaves the other sections untouched', () => {
  const result = applyRules(sections(), [
    { action: 'replace', section: 'harness:identity', text: 'You are a coding assistant.' },
  ])
  assert.deepEqual(result.sections.map(item => item.name), ['harness:identity', 'plan:policy', 'tool:read'])
  assert.equal(textOf(result.sections, 'harness:identity'), 'You are a coding assistant.')
  assert.equal(textOf(result.sections, 'plan:policy'), 'Approval policy block.')
  assert.equal(textOf(result.sections, 'tool:read'), 'Read files.')
  assert.deepEqual(result.report, [{ index: 0, status: 'applied', hits: 1 }])
})

test('replace with empty text empties the section but keeps its name and position', () => {
  const result = applyRules(sections(), [
    { action: 'replace', section: 'plan:policy', text: '' },
  ])
  assert.deepEqual(result.sections.map(item => item.name), ['harness:identity', 'plan:policy', 'tool:read'])
  assert.equal(result.sections[1].name, 'plan:policy')
  assert.equal(result.sections[1].text, '')
  assert.equal(textOf(result.sections, 'harness:identity'), 'You are an AI agent powered by DeepSeek Harness.')
  assert.equal(textOf(result.sections, 'tool:read'), 'Read files.')
  assert.deepEqual(result.report, [{ index: 0, status: 'applied', hits: 1 }])
})

test('replace with a blank section is rejected and changes nothing', () => {
  const input = sections()
  const result = applyRules(input, [
    { action: 'replace', section: '', text: 'Replacement text.' },
  ])
  assert.deepEqual(result.sections, input)
  assert.equal(result.report.length, 1)
  assert.equal(result.report[0].status, 'invalid')
  assert.equal(result.report[0].hits, 0)
  assert.equal(typeof result.report[0].error, 'string')
  assert.ok((result.report[0].error ?? '').length > 0)
})

test('replace naming an absent section changes nothing and is reported as absent', () => {
  const input = sections()
  const result = applyRules(input, [
    { action: 'replace', section: 'deployment:persona-prefix', text: 'Replacement text.' },
  ])
  assert.deepEqual(result.sections, input)
  assert.deepEqual(result.report, [{ index: 0, status: 'absent', hits: 0 }])
})

test('a literal rewrite replaces every non-overlapping occurrence', () => {
  const words = applyRules([section('s', 'one two one three one')], [
    { action: 'rewrite', section: 's', find: 'one', replace: 'X' },
  ])
  assert.equal(words.sections[0].text, 'X two X three X')
  assert.equal(words.report[0].hits, 3)

  // "aba" occurs twice in "ababa" only if the scan overlaps its own match.
  const overlapping = applyRules([section('s', 'ababa')], [
    { action: 'rewrite', section: 's', find: 'aba', replace: 'X' },
  ])
  assert.equal(overlapping.sections[0].text, 'Xba')
  assert.equal(overlapping.report[0].hits, 1)
})

test('a regex rewrite replaces every non-overlapping occurrence', () => {
  const digits = applyRules([section('s', 'abc123def456')], [
    { action: 'rewrite', section: 's', match: 'regex', find: '\\d+', replace: '#' },
  ])
  assert.equal(digits.sections[0].text, 'abc#def#')
  assert.equal(digits.report[0].hits, 2)

  const caseInsensitive = applyRules([section('s', 'ABC abc Abc')], [
    { action: 'rewrite', section: 's', match: 'regex', find: 'abc', flags: 'i', replace: 'x' },
  ])
  assert.equal(caseInsensitive.sections[0].text, 'x x x')
  assert.equal(caseInsensitive.report[0].hits, 3)
})

test('deleting the middle block removes its text but no adjacent blank line', () => {
  const result = applyRules([section('s', 'A\n\nB\n\nC')], [
    { action: 'rewrite', section: 's', find: 'B', unit: 'block', replace: '' },
  ])
  assert.equal(result.sections[0].text, 'A\n\nC')
  assert.deepEqual(result.report, [{ index: 0, status: 'applied', hits: 1 }])
})

test('replacing a block keeps a leading blank line the section already has', () => {
  const result = applyRules([section('s', '\nA\n\nB')], [
    { action: 'rewrite', section: 's', find: 'A', unit: 'block', replace: 'X' },
  ])
  assert.equal(result.sections[0].text, '\nX\n\nB')
  assert.equal(result.report[0].hits, 1)
})

test('a replacement containing its own find text is not matched again', () => {
  const expanded = applyRules([section('s', 'You are a coding agent')], [
    { action: 'rewrite', section: 's', find: 'agent', replace: 'agent, not a chatbot' },
  ])
  assert.equal(expanded.sections[0].text, 'You are a coding agent, not a chatbot')
  assert.equal(expanded.report[0].hits, 1)

  const doubled = applyRules([section('s', 'aa')], [
    { action: 'rewrite', section: 's', find: 'aa', replace: 'aaaa' },
  ])
  assert.equal(doubled.sections[0].text, 'aaaa')
  assert.equal(doubled.report[0].hits, 1)
})

test('a zero-length regex match cannot loop forever', { timeout: 5000 }, () => {
  const result = applyRules([section('s', 'a\nb')], [
    { action: 'rewrite', section: 's', match: 'regex', find: '^', flags: 'm', replace: '-' },
  ])
  assert.equal(result.sections[0].text, '-a\n-b')
  assert.equal(result.report[0].status, 'applied')
  assert.equal(result.report[0].hits, 2)
})

test('an invalid regex marks only that rule invalid and leaves the rest of the transform intact', () => {
  const result = applyRules([section('s', 'foo bar')], [
    { action: 'rewrite', section: 's', match: 'regex', find: '(', replace: 'x' },
    { action: 'rewrite', section: 's', find: 'bar', replace: 'BAZ' },
  ])
  assert.equal(result.report[0].status, 'invalid')
  assert.equal(result.report[0].hits, 0)
  assert.equal(typeof result.report[0].error, 'string')
  assert.equal(result.report[1].status, 'applied')
  assert.equal(result.report[1].hits, 1)
  assert.equal(result.sections[0].text, 'foo BAZ')
})

test('two rules run in array order and the second sees the first output', () => {
  const result = applyRules([section('s', 'alpha')], [
    { action: 'replace', section: 's', text: 'beta' },
    { action: 'rewrite', section: 's', find: 'beta', replace: 'gamma' },
  ])
  assert.equal(result.sections[0].text, 'gamma')
  assert.deepEqual(result.report.map(entry => entry.status), ['applied', 'applied'])
  assert.deepEqual(result.report.map(entry => entry.hits), [1, 1])
})

test('a disabled rule does not run', () => {
  const input = sections()
  const result = applyRules(input, [
    { enabled: false, action: 'replace', section: 'harness:identity', text: 'Replacement text.' },
  ])
  assert.deepEqual(result.sections, input)
  assert.deepEqual(result.report, [{ index: 0, status: 'no-match', hits: 0 }])
})

test('applyRules does not mutate the input array or the input section objects', () => {
  const input = Object.freeze([
    Object.freeze(section('a', 'alpha')),
    Object.freeze(section('b', 'beta')),
    Object.freeze(section('c', 'gamma')),
  ])
  const snapshot = input.map(item => ({ ...item }))
  const result = applyRules(input, [
    { action: 'replace', section: 'b', text: 'BETA' },
    { action: 'rewrite', section: 'c', find: 'gamma', replace: 'GAMMA' },
  ])
  assert.deepEqual(input.map(item => ({ ...item })), snapshot)
  assert.notStrictEqual(result.sections, input)
  assert.equal(input[0].text, 'alpha')
  assert.equal(input[1].text, 'beta')
  assert.equal(input[2].text, 'gamma')
  assert.equal(textOf(result.sections, 'b'), 'BETA')
  assert.equal(textOf(result.sections, 'c'), 'GAMMA')
})

test('a rule with an empty section filter affects every section it matches', () => {
  const result = applyRules(
    [section('a', 'foo a'), section('b', 'foo b'), section('c', 'bar c')],
    [{ action: 'rewrite', section: '', find: 'foo', replace: 'X' }],
  )
  assert.equal(textOf(result.sections, 'a'), 'X a')
  assert.equal(textOf(result.sections, 'b'), 'X b')
  assert.equal(textOf(result.sections, 'c'), 'bar c')
  assert.equal(result.report[0].status, 'applied')
  assert.equal(result.report[0].hits, 2)
})

test('deleting a block consumes the whole adjacent separator run', () => {
  const deleteBlock = (source: string, find: string): { text: string; hits: number } => {
    const result = applyRules([section('s', source)], [
      { action: 'rewrite', section: 's', find, unit: 'block', replace: '' },
    ])
    return { text: result.sections[0].text, hits: result.report[0].hits }
  }
  assert.deepEqual(deleteBlock('A\n\n\nB\n\n\nC', 'B'), { text: 'A\n\nC', hits: 1 })
  assert.deepEqual(deleteBlock('A\n\nB\n\n', 'B'), { text: 'A', hits: 1 })
  assert.deepEqual(deleteBlock('A\n\nB', 'B'), { text: 'A', hits: 1 })
  assert.deepEqual(deleteBlock('A\n\nB\n\nC', 'A'), { text: 'B\n\nC', hits: 1 })
})

test('a replace whose text already equals the section reports unchanged', () => {
  const unchanged = applyRules([section('s', 'hello')], [
    { action: 'replace', section: 's', text: 'hello' },
  ])
  assert.deepEqual(unchanged.report, [{ index: 0, status: 'unchanged', hits: 0 }])
  assert.deepEqual(unchanged.sections, [section('s', 'hello')])

  const changed = applyRules([section('s', 'hello')], [
    { action: 'replace', section: 's', text: 'world' },
  ])
  assert.deepEqual(changed.report, [{ index: 0, status: 'applied', hits: 1 }])
  assert.equal(changed.sections[0].text, 'world')
})

test('a rewrite that finds no occurrence reports no-match', () => {
  const input = [section('s', 'hello')]
  const result = applyRules(input, [{ action: 'rewrite', section: 's', find: 'missing', replace: 'X' }])
  assert.deepEqual(result.sections, input)
  assert.deepEqual(result.report, [{ index: 0, status: 'no-match', hits: 0 }])
})

test('a rewrite whose section filter matches no section reports absent', () => {
  const input = [section('s', 'hello')]
  const result = applyRules(input, [{ action: 'rewrite', section: 'other', find: 'hello', replace: 'X' }])
  assert.deepEqual(result.sections, input)
  assert.deepEqual(result.report, [{ index: 0, status: 'absent', hits: 0 }])
})

test('replacing empty text with empty text on an existing section reports unchanged', () => {
  const input = [section('dsh-context:prompt-prefix', '')]
  const result = applyRules(input, [{ action: 'replace', section: 'dsh-context:prompt-prefix', text: '' }])
  assert.deepEqual(result.sections, input)
  assert.deepEqual(result.report, [{ index: 0, status: 'unchanged', hits: 0 }])
})

test('a rewrite with an empty find is invalid and changes nothing', () => {
  for (const find of ['', undefined]) {
    const input = [section('s', 'hello')]
    const result = applyRules(input, [{ action: 'rewrite', section: 's', find, replace: 'X' }])
    assert.deepEqual(result.sections, input)
    assert.equal(result.report.length, 1)
    assert.equal(result.report[0].status, 'invalid')
    assert.equal(result.report[0].hits, 0)
    assert.equal(typeof result.report[0].error, 'string')
  }
})
