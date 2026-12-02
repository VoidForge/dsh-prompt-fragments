/**
 * The bundle's Plugins page.
 *
 * The component is created inside the browser factory so React comes from the
 * client module table and never from a second installation. Every visible
 * string comes from the locale dictionaries through the slot's translator.
 */
import { applyRules } from '../rules.ts'
import type { RuleOutcome } from '../rules.ts'
import { draftRule } from './controller.ts'
import type { ConfigForm, PreviewPart, RuleDraft, Store } from './controller.ts'

/** The translator the slot renderer passes for this namespace. */
export type Translate = (key: string, values?: Record<string, string>) => string

/** One change event as the panel reads it. */
interface ChangeEvent<T> {
  target: T
}

/** The React members the browser half uses. */
export interface ReactLike {
  createElement(
    type: string | ((props: never) => unknown),
    props?: Record<string, unknown> | null,
    ...children: unknown[]
  ): unknown
  useState<T>(initial: T | (() => T)): [T, (next: T | ((previous: T) => T)) => void]
  useEffect(effect: () => void | (() => void), deps?: readonly unknown[]): void
}

/** Props the slot injects into the page. */
export interface PanelProps {
  view: 'summary' | 'page'
  t?: Translate
  configForm: ConfigForm
  store: Store
}

/** Staged rule edits plus the revision fence captured at the first edit. */
interface Draft {
  rules: RuleDraft[]
  baseRevision: number | undefined
}

/** One card's values and callbacks. */
interface RuleCardProps {
  index: number
  rule: RuleDraft
  open: boolean
  t: Translate
  disabled: boolean
  problem: string | undefined
  result: string | undefined
  canUp: boolean
  canDown: boolean
  onToggle(): void
  onChange(patch: Partial<RuleDraft>): void
  onDelete(): void
  onUp(): void
  onDown(): void
}

/** Same pattern the Host schema applies to regular-expression flags. */
const FLAG_PATTERN = /^[ims]*$/

const CSS = `
.pf-panel { display:flex; flex-direction:column; gap:14px; max-width:720px; font-size:13px; line-height:1.5; color:var(--dsw-alias-label-primary); }
.pf-header { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
.pf-title { margin:0; font-size:14px; font-weight:600; }
.pf-section-title { margin:0; font-size:13px; font-weight:600; }
.pf-muted { margin:0; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
.pf-note { margin:0; font-size:12px; line-height:1.5; }
.pf-warn { margin:0; font-size:12px; line-height:1.5; color:var(--dsw-alias-state-error-primary); }
.pf-error { margin:0; font-size:12px; line-height:1.5; color:var(--dsw-alias-state-error-primary); }
.pf-switch { position:relative; flex:none; width:40px; height:22px; padding:0; border:0; border-radius:11px; cursor:pointer; background:var(--dsw-alias-border-l1); }
.pf-switch:disabled { opacity:0.5; cursor:default; }
.pf-switch-on { background:var(--dsw-alias-brand-primary); }
.pf-knob { position:absolute; top:2px; left:2px; width:18px; height:18px; border-radius:50%; background:var(--dsw-alias-bg-base); transition:transform 120ms ease; }
.pf-switch-on .pf-knob { transform:translateX(18px); }
.pf-switch:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:2px; }
.pf-section-head { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.pf-toolbar { display:flex; align-items:center; gap:8px; }
.pf-menu { position:relative; }
.pf-menu-list { position:absolute; z-index:10; top:100%; right:0; margin-top:4px; min-width:190px; padding:4px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-base); }
.pf-menu-item { display:block; width:100%; padding:6px 8px; border:0; border-radius:4px; background:none; color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; text-align:left; cursor:pointer; }
.pf-menu-item:hover { background:var(--dsw-alias-bg-layer-1); }
.pf-btn { appearance:none; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; padding:4px 10px; background:transparent; color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; line-height:1.5; cursor:pointer; }
.pf-btn:hover:not(:disabled) { background:var(--dsw-alias-bg-layer-1); }
.pf-btn:disabled { opacity:0.4; cursor:default; }
.pf-btn:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.pf-primary { border-color:transparent; background:var(--dsw-alias-label-primary); color:var(--dsw-alias-bg-base); }
.pf-icon-btn { width:24px; height:24px; padding:0; font-size:13px; }
.pf-card { display:flex; flex-direction:column; gap:8px; padding:8px 10px; border:1px solid var(--dsw-alias-border-l1); border-radius:8px; }
.pf-card-off { opacity:0.85; }
.pf-card-head { display:flex; align-items:center; gap:8px; }
.pf-card-body { display:flex; flex-direction:column; gap:8px; }
.pf-summary { flex:1; min-width:0; padding:0; border:0; background:none; color:inherit; font:inherit; text-align:left; cursor:pointer; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.pf-check, .pf-radio, .pf-render-toggle { flex:none; margin:0; accent-color:var(--dsw-alias-brand-primary); }
.pf-row { display:flex; align-items:flex-start; gap:12px; }
.pf-label { flex:none; width:86px; padding-top:4px; font-size:12px; color:var(--dsw-alias-label-secondary); }
.pf-field { display:flex; flex:1; flex-direction:column; gap:3px; min-width:0; }
.pf-input { width:100%; box-sizing:border-box; padding:4px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; }
.pf-textarea { width:100%; box-sizing:border-box; min-height:56px; padding:6px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font-family:Consolas,var(--ds-font-family-code,"SF Mono","JetBrains Mono","Fira Code","Liberation Mono",Menlo,monospace); font-size:12px; line-height:1.5; resize:vertical; }
.pf-input:focus-visible, .pf-textarea:focus-visible { outline:2px solid var(--dsw-alias-brand-primary); outline-offset:1px; }
.pf-flags-input { max-width:96px; }
.pf-group { display:flex; flex-wrap:wrap; gap:12px; padding-top:4px; }
.pf-radio-label { display:inline-flex; align-items:center; gap:5px; font-size:12px; cursor:pointer; }
.pf-hint { margin:0; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
.pf-result { margin:0; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); }
.pf-footer { display:flex; flex-wrap:wrap; align-items:center; gap:8px; }
.pf-preview { display:flex; flex-direction:column; gap:8px; padding-top:12px; border-top:1px solid var(--dsw-alias-border-l1); }
.pf-preview-body { display:flex; flex-direction:column; gap:8px; }
.pf-select { padding:4px 8px; border:1px solid var(--dsw-alias-border-l1); border-radius:6px; background:var(--dsw-alias-bg-layer-1); color:var(--dsw-alias-label-primary); font:inherit; font-size:12px; }
.pf-diff { display:flex; flex-direction:column; gap:4px; padding:6px 0; }
.pf-diff-head { display:flex; align-items:center; gap:8px; }
.pf-diff-name { font-family:Consolas,var(--ds-font-family-code,"SF Mono","JetBrains Mono","Fira Code","Liberation Mono",Menlo,monospace); font-size:12px; }
.pf-unchanged { font-family:Consolas,var(--ds-font-family-code,"SF Mono","JetBrains Mono","Fira Code","Liberation Mono",Menlo,monospace); }
.pf-badge { flex:none; padding:0 6px; border:1px solid var(--dsw-alias-border-l1); border-radius:999px; font-size:11px; line-height:16px; color:var(--dsw-alias-label-secondary); }
.pf-badge-changed { border-color:var(--dsw-alias-brand-primary); color:var(--dsw-alias-brand-primary); }
.pf-badge-removed { border-color:var(--dsw-alias-state-error-primary); color:var(--dsw-alias-state-error-primary); }
.pf-pre { margin:0; padding:6px 8px; border-radius:6px; background:var(--dsw-alias-bg-layer-1); font-family:Consolas,var(--ds-font-family-code,"SF Mono","JetBrains Mono","Fira Code","Liberation Mono",Menlo,monospace); font-size:12px; line-height:1.5; white-space:pre-wrap; overflow-wrap:anywhere; }
.pf-pre-before { color:var(--dsw-alias-state-error-primary); }
.pf-details { font-size:12px; }
.pf-render { display:flex; flex-direction:column; gap:8px; margin-top:6px; }
.pf-render-part { display:flex; flex-direction:column; gap:3px; padding-left:8px; border-left:2px solid var(--dsw-alias-border-l1); }
.pf-render-head { display:flex; align-items:center; gap:8px; }
.pf-render-empty { margin:0; font-size:12px; line-height:1.5; color:var(--dsw-alias-label-secondary); font-style:italic; }
.pf-details summary { cursor:pointer; color:var(--dsw-alias-label-secondary); }
`

/**
 * Build the page component.
 * @param React Client React module from the browser module table.
 * @returns The slot component.
 */
export function createPanel(React: ReactLike): (props: PanelProps) => unknown {
  const h = React.createElement
  const useState = React.useState
  const useEffect = React.useEffect

  /**
   * One rule card. Expansion state lives in the page so a new card can open
   * itself and a moved card keeps its place in the list.
   * @param props Card values and callbacks.
   * @returns The card.
   */
  function RuleCard(props: RuleCardProps): unknown {
    const { index, rule, open, t, disabled, problem, result, canUp, canDown } = props
    const number = String(index + 1)
    const summary = !rule.enabled
      ? t('summaryOff', { n: number })
      : rule.action === 'replace'
        ? t('summaryReplace', { n: number, section: rule.section === '' ? t('everySection') : rule.section })
        : rule.section === ''
          ? t('summaryRewriteAll', { n: number })
          : t('summaryRewrite', { n: number, section: rule.section })

    const row = (label: string, control: unknown): unknown =>
      h('div', { className: 'pf-row' }, h('span', { className: 'pf-label' }, label), control)

    const radio = (name: string, value: string, checked: boolean, label: string, patch: Partial<RuleDraft>): unknown =>
      h('label', { className: 'pf-radio-label', key: value },
        h('input', {
          type: 'radio',
          className: 'pf-radio',
          name,
          value,
          checked,
          disabled,
          onChange: () => { props.onChange(patch) },
        }),
        h('span', null, label))

    const textarea = (value: string, patch: (next: string) => Partial<RuleDraft>): unknown =>
      h('textarea', {
        className: 'pf-textarea',
        rows: 3,
        spellCheck: false,
        value,
        disabled,
        onChange: (event: ChangeEvent<{ value: string }>) => { props.onChange(patch(event.target.value)) },
      })

    const braceWarning = (value: string): unknown =>
      /\{\{/.test(value) ? h('p', { className: 'pf-warn' }, t('braceWarning')) : null

    const children: unknown[] = [
      h('div', { className: 'pf-card-head', key: 'head' },
        h('input', {
          type: 'checkbox',
          className: 'pf-check',
          checked: rule.enabled,
          disabled,
          'aria-label': t('enableRule', { n: number }),
          onChange: (event: ChangeEvent<{ checked: boolean }>) => { props.onChange({ enabled: event.target.checked }) },
        }),
        h('button', {
          type: 'button',
          className: 'pf-summary',
          'aria-expanded': open,
          onClick: props.onToggle,
        }, summary),
        h('button', {
          type: 'button',
          className: 'pf-btn pf-icon-btn',
          disabled: disabled || !canUp,
          'aria-label': t('moveUp'),
          title: t('moveUp'),
          onClick: props.onUp,
        }, '↑'),
        h('button', {
          type: 'button',
          className: 'pf-btn pf-icon-btn',
          disabled: disabled || !canDown,
          'aria-label': t('moveDown'),
          title: t('moveDown'),
          onClick: props.onDown,
        }, '↓'),
        h('button', {
          type: 'button',
          className: 'pf-btn pf-icon-btn',
          disabled,
          'aria-label': t('deleteRule'),
          title: t('deleteRule'),
          onClick: props.onDelete,
        }, '×')),
    ]

    if (open) {
      children.push(row(t('action'), h('div', { className: 'pf-group' },
        radio('pf-action-' + index, 'replace', rule.action === 'replace', t('actionReplace'), { action: 'replace' }),
        radio('pf-action-' + index, 'rewrite', rule.action === 'rewrite', t('actionRewrite'), { action: 'rewrite' }))))
      children.push(row(t('section'), h('div', { className: 'pf-field' },
        h('input', {
          className: 'pf-input',
          type: 'text',
          list: 'pf-section-names',
          spellCheck: false,
          value: rule.section,
          disabled,
          onChange: (event: ChangeEvent<{ value: string }>) => { props.onChange({ section: event.target.value }) },
        }),
        h('p', { className: 'pf-hint' }, rule.action === 'replace' ? t('sectionRequiredHint') : t('sectionFilterHint')))))

      if (rule.action === 'replace') {
        children.push(row(t('newText'), h('div', { className: 'pf-field' },
          textarea(rule.text, (value) => ({ text: value })),
          h('p', { className: 'pf-hint' }, t('newTextHint', { section: rule.section === '' ? t('everySection') : rule.section })),
          braceWarning(rule.text))))
      } else {
        children.push(row(t('match'), h('div', { className: 'pf-group' },
          radio('pf-match-' + index, 'text', rule.match === 'text', t('matchText'), { match: 'text' }),
          radio('pf-match-' + index, 'regex', rule.match === 'regex', t('matchRegex'), { match: 'regex' }))))
        children.push(row(t('find'), h('div', { className: 'pf-field' },
          textarea(rule.find, (value) => ({ find: value })),
          h('p', { className: 'pf-hint' }, t('findHint')))))
        children.push(row(t('flags'), h('div', { className: 'pf-field' },
          h('input', {
            className: 'pf-input pf-flags-input',
            type: 'text',
            value: rule.flags,
            maxLength: 3,
            spellCheck: false,
            disabled,
            'aria-invalid': FLAG_PATTERN.test(rule.flags) ? undefined : true,
            onChange: (event: ChangeEvent<{ value: string }>) => { props.onChange({ flags: event.target.value }) },
          }),
          h('p', { className: 'pf-hint' }, t('flagsHint')))))
        children.push(row(t('unit'), h('div', { className: 'pf-group' },
          radio('pf-unit-' + index, 'text', rule.unit === 'text', t('unitText'), { unit: 'text' }),
          radio('pf-unit-' + index, 'block', rule.unit === 'block', t('unitBlock'), { unit: 'block' }),
          radio('pf-unit-' + index, 'section', rule.unit === 'section', t('unitSection'), { unit: 'section' }))))
        children.push(row(t('replaceField'), h('div', { className: 'pf-field' },
          textarea(rule.replace, (value) => ({ replace: value })),
          h('p', { className: 'pf-hint' }, t('replaceHint')),
          braceWarning(rule.replace))))
      }

      if (problem !== undefined) children.push(h('p', { className: 'pf-error', role: 'status' }, problem))
      if (result !== undefined && problem === undefined) children.push(h('p', { className: 'pf-result' }, result))
    }

    return h('div', { className: 'pf-card' + (rule.enabled ? '' : ' pf-card-off') }, ...children)
  }

  /**
   * The bundle's page. React state for both sources lives here, the way the
   * bundles already rendering on this page read their configuration form.
   * @param props Slot view, injected form and store, and the translator.
   * @returns The page, or null for a view this entry does not render.
   */
  function Panel(props: PanelProps): unknown {
    const t: Translate = typeof props.t === 'function' ? props.t : (key: string) => key
    const form = props.configForm
    const store = props.store
    const [formSnapshot, setFormSnapshot] = useState(() => form.getSnapshot())
    const [storeSnapshot, setStoreSnapshot] = useState(() => store.getSnapshot())
    const [draft, setDraft] = useState<Draft | undefined>(undefined)
    const [openIndex, setOpenIndex] = useState<number | undefined>(undefined)
    const [selected, setSelected] = useState<string>('')
    const [renderVariables, setRenderVariables] = useState(true)
    const [saveError, setSaveError] = useState<string | undefined>(undefined)
    const [copied, setCopied] = useState(false)
    const [addOpen, setAddOpen] = useState(false)

    useEffect(() => {
      setFormSnapshot(form.getSnapshot())
      return form.subscribe(() => { setFormSnapshot(form.getSnapshot()) })
    }, [form])

    useEffect(() => {
      setStoreSnapshot(store.getSnapshot())
      return store.subscribe(() => { setStoreSnapshot(store.getSnapshot()) })
    }, [store])

    useEffect(() => {
      void store.loadPreview(selected === '' ? undefined : selected, renderVariables ? 'variables' : 'literal')
    }, [store, selected, renderVariables])

    if (props.view !== 'page') return null

    const style = h('style', { dangerouslySetInnerHTML: { __html: CSS } })
    const panel = (children: unknown[]): unknown => h('div', { className: 'pf-panel' }, style, ...children)

    if (formSnapshot.status === 'loading') {
      return panel([h('p', { className: 'pf-muted', role: 'status', key: 'loading' }, t('loading'))])
    }
    if (formSnapshot.status !== 'ready') {
      return panel([h('p', { className: 'pf-muted', role: 'status', key: 'unavailable' }, t('unavailable'))])
    }

    const value = formSnapshot.value ?? {}
    const enabled = value.enabled !== false
    const writable = formSnapshot.writable !== false
    const acceptedRules: RuleDraft[] = Array.isArray(value.rules) ? value.rules.map(draftRule) : []
    const busy = storeSnapshot.busy
    const preview = storeSnapshot.preview
    const agents = storeSnapshot.status?.agents ?? []
    const rules = draft?.rules ?? [...acceptedRules]
    const dirty = draft !== undefined
    const locked = !writable || busy

    const problemFor = (rule: RuleDraft): string | undefined => {
      if (!rule.enabled) return undefined
      if (rule.action === 'replace') return rule.section.trim() === '' ? t('sectionRequired') : undefined
      if (rule.find === '') return t('findRequired')
      if (!FLAG_PATTERN.test(rule.flags)) return t('flagsInvalid')
      return undefined
    }
    const problems = rules.map(problemFor)
    const hasProblem = problems.some(problem => problem !== undefined)
    const canSave = dirty && writable && !busy && !hasProblem

    const plural = (value: number, one: string, many: string): string =>
      t(value === 1 ? one : many, { n: String(value) })

    const resultText = (rule: RuleDraft, outcome: RuleOutcome | undefined): string | undefined => {
      if (!rule.enabled) return t('resultDisabled')
      if (outcome === undefined) return undefined
      if (outcome.status === 'invalid') return t('resultInvalid')
      if (outcome.status === 'absent') {
        return t('resultAbsent', { section: rule.section === '' ? t('everySection') : rule.section })
      }
      if (outcome.status === 'unchanged') {
        return t('resultUnchanged', { section: rule.section === '' ? t('everySection') : rule.section })
      }
      if (outcome.status === 'no-match') return t('resultNoMatch')
      if (rule.action === 'replace') {
        return t('resultReplace', {
          section: rule.section === '' ? t('everySection') : rule.section,
          sections: plural(outcome.hits, 'sectionsOne', 'sectionsMany'),
        })
      }
      const matches = plural(outcome.hits, 'matchesOne', 'matchesMany')
      return rule.replace === '' ? t('resultRewriteEmpty', { matches }) : t('resultRewrite', { matches })
    }

    // A superseded or empty preview has no section text to test a draft against.
    const previewSections = preview !== undefined
      && preview.scope !== 'superseded'
      && preview.sections.length > 0
      ? preview.sections
      : undefined
    const sectionNames = previewSections?.map(section => section.name) ?? []
    const outcomeFor = (rule: RuleDraft): RuleOutcome | undefined => {
      if (previewSections === undefined) return undefined
      const base = previewSections.map(section => ({ name: section.name, text: section.before }))
      return applyRules(base, [rule]).report[0]
    }

    const edit = (next: RuleDraft[]): void => {
      setSaveError(undefined)
      setDraft({ rules: next, baseRevision: draft?.baseRevision ?? formSnapshot.revision })
    }
    const update = (index: number, patch: Partial<RuleDraft>): void => {
      edit(rules.map((rule, position) => position === index ? { ...rule, ...patch } : rule))
    }
    const remove = (index: number): void => {
      setOpenIndex(openIndex === undefined ? undefined : openIndex === index ? undefined : openIndex > index ? openIndex - 1 : openIndex)
      edit(rules.filter((_rule, position) => position !== index))
    }
    const move = (index: number, delta: number): void => {
      const target = index + delta
      if (target < 0 || target >= rules.length) return
      const next = [...rules]
      const [moved] = next.splice(index, 1)
      next.splice(target, 0, moved)
      setOpenIndex(target)
      edit(next)
    }
    const addRule = (action: 'replace' | 'rewrite'): void => {
      const next = [...rules, draftRule({ action })]
      edit(next)
      setOpenIndex(next.length - 1)
      setAddOpen(false)
    }
    const discard = (): void => {
      setDraft(undefined)
      setOpenIndex(undefined)
      setSaveError(undefined)
    }
    const save = (): void => {
      if (!canSave || draft === undefined) return
      setSaveError(undefined)
      void store.saveRules(draft.rules, draft.baseRevision).then((outcome) => {
        if (outcome === 'saved') {
          setDraft(undefined)
          void store.loadPreview(selected === '' ? undefined : selected, renderVariables ? 'variables' : 'literal')
          return
        }
        if (outcome === 'refused') {
          // Keep the draft but advance its fence to the revision another window
          // produced, so a retry applies the draft instead of being refused again.
          const revision = form.getSnapshot().revision
          setDraft(current => current === undefined ? current : { ...current, baseRevision: revision })
        }
        setSaveError(outcome === 'refused' ? 'saveRefused' : 'saveFailed')
      })
    }
    const toggle = (): void => {
      if (locked) return
      setSaveError(undefined)
      void store.setEnabled(!enabled).then((outcome) => {
        if (outcome !== 'saved') {
          setSaveError(outcome === 'refused' ? 'switchRefused' : 'saveFailed')
          return
        }
        // `form.set` bumps the namespace revision; an open draft must keep a
        // fence that the next Save can still satisfy.
        const revision = form.getSnapshot().revision
        setDraft(current => current === undefined ? current : { ...current, baseRevision: revision })
        void store.loadPreview(selected === '' ? undefined : selected, renderVariables ? 'variables' : 'literal')
      })
    }
    const refresh = (): void => {
      setCopied(false)
      void store.refreshPreview(selected === '' ? undefined : selected, renderVariables ? 'variables' : 'literal')
    }
    const copy = (): void => {
      const value = preview?.rendered.after ?? ''
      const clipboard = navigator.clipboard
      if (clipboard === undefined) return
      void clipboard.writeText(value).then(() => { setCopied(true) }, () => { setCopied(false) })
    }

    const isRenderNote = (note: string): boolean =>
      note.startsWith('not-renderable:') || note.startsWith('render-error:')
    const noteLine = (note: string, key: number): unknown => {
      if (note === 'no-live-assembly') return h('p', { className: 'pf-muted', key }, t('noLiveAssembly'))
      if (note.startsWith('returned-sections:')) {
        return h('p', { className: 'pf-muted', key }, t('supersededSections', { names: note.slice('returned-sections:'.length) }))
      }
      if (note.startsWith('literal-variable:')) {
        return h('p', { className: 'pf-muted', key },
          t('leftAsWritten', { names: note.slice('literal-variable:'.length) }))
      }
      if (note.startsWith('literal-section:')) {
        return h('p', { className: 'pf-muted', key },
          t('literalSection', { names: note.slice('literal-section:'.length) }))
      }
      if (note.startsWith('not-renderable:')) {
        return h('p', { className: 'pf-warn', role: 'status', key }, t('notRenderable', { message: note.slice('not-renderable:'.length) }))
      }
      if (note.startsWith('render-error:')) {
        return h('p', { className: 'pf-warn', role: 'status', key }, t('renderFailed', { message: note.slice('render-error:'.length) }))
      }
      return h('p', { className: 'pf-muted', key }, note)
    }
    const renderNotes = (preview?.notes ?? []).filter(isRenderNote)
    const otherNotes = (preview?.notes ?? []).filter(note => !isRenderNote(note))

    const diagnostics: unknown[] = []
    const statusErrors = storeSnapshot.status?.errors ?? []
    if (statusErrors.length > 0) {
      diagnostics.push(h('div', { className: 'pf-errors', role: 'status', key: 'errors' },
        h('p', { className: 'pf-section-title' }, t('errorsHeading')),
        ...statusErrors.map(error => h('p', { className: 'pf-error', key: 'error-' + error.index },
          t('ruleError', { n: String(error.index + 1), message: error.message })))))
    }
    if (storeSnapshot.message !== undefined) {
      diagnostics.push(h('p', { className: 'pf-error', role: 'status', key: 'message' }, storeSnapshot.message))
    }
    // A rule whose text cannot render leaves the prompt untransformed; say so
    // above the rules, where the rule that introduced the reference is edited.
    for (const [index, note] of renderNotes.entries()) diagnostics.push(noteLine(note, index))
    if (!writable) {
      diagnostics.push(h('p', { className: 'pf-note', role: 'status', key: 'readonly' }, t('readOnly')))
    }
    if (saveError !== undefined) {
      diagnostics.push(h('p', { className: 'pf-error', role: 'status', key: 'save-error' }, t(saveError)))
    }

    let previewBody: unknown
    if (!storeSnapshot.previewAvailable) {
      previewBody = h('p', { className: 'pf-muted' }, t('previewUnavailable'))
    } else if (preview === undefined) {
      previewBody = h('p', { className: 'pf-muted', role: 'status' }, busy ? t('previewLoading') : t('previewEmpty'))
    } else if (preview.scope === 'unobserved') {
      previewBody = h('div', { className: 'pf-preview-body' },
        h('p', { className: 'pf-muted', role: 'status' }, t('unobservedSession')))
    } else if (preview.scope === 'superseded') {
      previewBody = h('div', { className: 'pf-preview-body' },
        h('p', { className: 'pf-note' }, t('superseded')),
        h('p', { className: 'pf-muted' }, t('supersededWhy')),
        ...otherNotes.map(noteLine))
    } else {
      // Every section is listed. Hiding the unchanged ones made the list look
      // shorter than the prompt and left no way to expand it.
      const rows: unknown[] = []
      for (const section of preview.sections) {
        const changed = section.before !== section.after
        if (!changed) {
          rows.push(h('p', { className: 'pf-muted pf-unchanged', key: section.name },
            h('span', { className: 'pf-diff-name' }, section.name), ' · ' + t('unchanged')))
          continue
        }
        rows.push(h('div', { className: 'pf-diff', key: section.name },
          h('div', { className: 'pf-diff-head' },
            h('span', { className: 'pf-diff-name' }, section.name),
            h('span', { className: 'pf-badge ' + (section.after === '' ? 'pf-badge-removed' : 'pf-badge-changed') },
              section.after === '' ? t('removed') : t('changed'))),
          h('pre', { className: 'pf-pre pf-pre-before' }, '- ' + section.before),
          section.after === ''
            ? null
            : h('pre', { className: 'pf-pre pf-pre-after' }, '+ ' + section.after)))
      }
      // The Host splits the rendered prompt by section, so each label here sits
      // exactly where that section starts. An empty section contributes no text
      // but still gets its tag, which the plain prompt cannot show.
      const sectionDiff = new Map(preview.sections.map(section => [section.name, section]))
      // The Host always splits the render. A preview with no split, or an empty
      // split alongside text, comes from a Host of another version, so show the
      // text once without labels rather than an empty block.
      const split: readonly PreviewPart[] = preview.rendered.parts ?? []
      const unsplit = preview.rendered.parts === undefined
        || (split.length === 0 && preview.rendered.after !== '')
      const renderedParts = unsplit
        ? [h('pre', { className: 'pf-pre', key: 'render-unsplit' }, preview.rendered.after)]
        : split.map((part, index) => {
        const diff = sectionDiff.get(part.name)
        const changed = diff !== undefined && diff.before !== diff.after
        const removed = changed && part.text === ''
        return h('div', { className: 'pf-render-part', key: part.name + ':' + index },
          h('div', { className: 'pf-render-head' },
            h('span', { className: 'pf-diff-name' }, part.name),
            changed
              ? h('span', { className: 'pf-badge ' + (removed ? 'pf-badge-removed' : 'pf-badge-changed') },
                removed ? t('removed') : t('changed'))
              : null),
          part.text === ''
            ? h('p', { className: 'pf-render-empty' }, t('emptySection'))
            : h('pre', { className: 'pf-pre' }, part.text))
      })
      previewBody = h('div', { className: 'pf-preview-body' },
        ...rows,
        h('details', { className: 'pf-details', open: true },
          h('summary', null, t('rendered')),
          h('div', { className: 'pf-render' }, ...renderedParts)),
        ...otherNotes.map(noteLine))
    }

    // Copy and Refresh stay reachable in every state that can show a preview,
    // not only when the diff rendered: a failed or empty preview is exactly when
    // the reader wants to ask the Host again.
    const previewToolbar = storeSnapshot.previewAvailable
      ? h('div', { className: 'pf-toolbar' },
        h('button', {
          type: 'button',
          className: 'pf-btn',
          onClick: copy,
          disabled: (preview?.rendered.after ?? '') === '',
        }, copied ? t('copied') : t('copyPrompt')),
        h('button', { type: 'button', className: 'pf-btn', onClick: refresh, disabled: busy }, t('refresh')))
      : null

    const selectedTitle = agents.find(agent => agent.sessionId === selected)?.title ?? selected
    // The endpoint's scope is authoritative: a session whose assembly has no
    // cache entry is reported as a deployment-scope preview, not as its prompt.
    const targetLine = preview !== undefined && preview.scope === 'deployment'
      ? t('targetDeployment')
      : selected === ''
        ? t('targetDeployment')
        : t('targetSession', { title: selectedTitle })
    const agentLabel = (agent: (typeof agents)[number]): string =>
      agent.preset === undefined ? agent.title : agent.title + ' · ' + agent.preset
    const target = h('div', { className: 'pf-toolbar' },
      h('span', { className: 'pf-label' }, t('target')),
      h('select', {
        className: 'pf-select',
        value: selected,
        disabled: busy,
        onChange: (event: ChangeEvent<{ value: string }>) => { setSelected(event.target.value); setCopied(false) },
      },
      h('option', { value: '' }, t('targetDeploymentOption')),
      ...agents.map(agent => h('option', { value: agent.sessionId, key: agent.sessionId }, agentLabel(agent)))),
      h('label', { className: 'pf-radio-label', key: 'render' },
        h('input', {
          type: 'checkbox',
          className: 'pf-render-toggle',
          checked: renderVariables,
          disabled: busy,
          onChange: (event: ChangeEvent<{ checked: boolean }>) => {
            setRenderVariables(event.target.checked)
            setCopied(false)
          },
        }),
        h('span', null, t('renderVariables'))))

    const literalNotice = renderVariables
      ? null
      : h('p', { className: 'pf-muted' }, t('literalMode'))

    const addMenu = h('div', { className: 'pf-menu' },
      h('button', {
        type: 'button',
        className: 'pf-btn',
        disabled: locked,
        'aria-expanded': addOpen,
        onClick: () => { setAddOpen(!addOpen) },
      }, t('addRule')),
      addOpen
        ? h('div', { className: 'pf-menu-list' },
          h('button', { type: 'button', className: 'pf-menu-item', onClick: () => { addRule('replace') } }, t('addReplace')),
          h('button', { type: 'button', className: 'pf-menu-item', onClick: () => { addRule('rewrite') } }, t('addRewrite')))
        : null)

    const cards = rules.length === 0
      ? [h('p', { className: 'pf-muted', key: 'empty' }, t('emptyRules'))]
      : rules.map((rule, index) => h(RuleCard, {
        key: 'rule-' + index,
        index,
        rule,
        open: openIndex === index,
        t,
        disabled: locked,
        problem: problems[index],
        result: resultText(rule, outcomeFor(rule)),
        canUp: index > 0,
        canDown: index < rules.length - 1,
        onToggle: () => { setOpenIndex(openIndex === index ? undefined : index) },
        onChange: (patch: Partial<RuleDraft>) => { update(index, patch) },
        onDelete: () => { remove(index) },
        onUp: () => { move(index, -1) },
        onDown: () => { move(index, 1) },
      }))

    const footer = h('div', { className: 'pf-footer' },
      h('button', { type: 'button', className: 'pf-btn pf-primary', disabled: !canSave, onClick: save },
        busy ? t('saving') : t('save')),
      h('button', { type: 'button', className: 'pf-btn', disabled: !dirty || busy, onClick: discard }, t('discard')),
      dirty ? h('span', { className: 'pf-muted' }, t('unsaved')) : null,
      hasProblem ? h('span', { className: 'pf-warn' }, t('fixRules')) : null)

    return panel([
      h('div', { className: 'pf-header', key: 'header' },
        h('div', null,
          h('p', { className: 'pf-title' }, t('heading')),
          h('p', { className: 'pf-muted' }, t('intro'))),
        h('button', {
          type: 'button',
          role: 'switch',
          className: 'pf-switch' + (enabled ? ' pf-switch-on' : ''),
          'aria-checked': enabled,
          'aria-label': t('enableLabel'),
          disabled: locked,
          onClick: toggle,
        }, h('span', { className: 'pf-knob' }))),
      h('datalist', { id: 'pf-section-names', key: 'sections' },
        ...sectionNames.map(name => h('option', { key: name, value: name }))),
      ...diagnostics,
      h('div', { className: 'pf-section-head', key: 'rules-head' },
        h('p', { className: 'pf-section-title' }, t('rules')),
        addMenu),
      ...cards,
      footer,
      h('div', { className: 'pf-preview', key: 'preview' },
        h('p', { className: 'pf-section-title' }, t('preview')),
        target,
        h('p', { className: 'pf-muted' }, targetLine),
        literalNotice,
        previewToolbar,
        previewBody),
    ])
  }

  return Panel
}
