# Prompt fragments

A DeepSeek Harness bundle that rewrites chosen fragments of the assembled system
prompt before each model request. You edit an ordered rule list on the bundle's
page in the sidebar **Plugins** panel; the page also shows the assembled prompt
for a live session before and after the rules.

The bundle ships `rules: []`. A fresh install changes no prompt text.

## Install

Install the directory from the **Plugins** page, then open the bundle's detail
page. A git install works from the repository as it is:
`https://github.com/VoidForge/dsh-prompt-fragments`. The page places the rule
editor between the description and the bundle's rows. The built entry points
under `lib/` are committed, so a linked or git install needs no build step, and
the package has no install script and no command-line interface.

The Host row is `prompt-fragments` in `cordis.patch.yml`. The browser half is
declared through `dsh.client` and loads as one classic script.

## Rules

Each rule is one of two actions.

**Replace section** sets the whole text of one named section to the rule's new
text, with no match trigger. The section name is required: replacing every
section at once would discard the whole prompt, so the page blocks Save while it
is blank and the transform reports such a rule `invalid`. An empty new text
removes the section's text but keeps the section, its name, and its position.

**Edit inside a section** finds text inside a section and edits the matched span.
The section filter is optional; an empty value means every section. Fields:

- Match: literal text, or a regular expression source with the `i`, `m`, and
  `s` flags.
- Find: what to look for. Required; an empty Find is reported `invalid` instead
  of matching everything.
- Flags: `i`, `m`, `s` for regular expressions only. Empty means case-sensitive.
  A value outside those letters blocks Save and is rejected by the schema.
- Unit: **Matched text** replaces every non-overlapping match; **Block** replaces
  the blank-line separated block containing the first match; **Section** replaces
  the whole section text when the Find matches anywhere in it.
- Replace: the replacement. Empty deletes the match, or the block, or the whole
  section.

Rules apply in list order, each to the output of the previous one. A rule that
matches nothing, and a disabled rule, leave the prompt unchanged. A rule whose
regular expression does not compile, or whose action the schema rejected, is
reported `invalid` and changes nothing; it does not stop the rules after it.

The block and section units fire once per section. The matched-text unit resumes
its scan after the replacement, not after the matched text, so a replacement that
contains the Find text cannot match its own output. A block replacement covers
the block text only, so replacing one block cannot glue the next block onto it.
Deleting a block consumes the whole adjacent run of blank lines, so the
surviving blocks keep at most one blank line between them and a trailing
separator does not remain.

The page reports one of four results per rule, and the two "nothing happened"
cases are told apart:

- `applied`: the rule changed something, with the number of replacements.
- `absent`: no section matched the rule's name, or a rewrite's section filter
  matched nothing. The rule is not the problem; the name is not in this assembly.
- `unchanged`: a replace found its section and the section already holds exactly
  the new text. Replacing an empty section with empty text is this case, not an
  absent one.
- `no-match`: a rewrite found its section but its Find does not occur there.

A disabled rule reports nothing. An `invalid` rule changes nothing and does not
stop the rules after it.

### Save and concurrency

The master switch writes `enabled` immediately. Every other control edits a
draft; **Save** writes the whole rule array in one settings mutation, and
**Discard** drops the draft. The write carries the settings revision read at the
first edit, so a concurrent edit from another window is refused instead of
overwritten. A refusal keeps the draft.

A rule's page result line is computed with the same pure transform the Host
runs, applied to the loaded preview. It describes that rule alone, not the
combined result of the whole list.

The Section field's datalist lists the names the last successful preview
returned. That list is illustrative: a rule may name any section the current
preset registers, including one the chosen preview did not show.

## Preview

The page calls the Host RPC channel `/prompt-fragments`:

- `status` lists the live agents, each agent's title, the agent preset its
  session was composed from, the rules reported for its last observed assembly,
  and any rule that cannot run.
- `preview` assembles the prompt for the chosen target. With a session it
  resolves the agent's model selection and step tool set exactly as the agent
  loop does, disposes the tool set, and assembles; without a session it assembles
  the deployment scope. Its payload carries `render`: `variables` (the default)
  substitutes what the assembly can resolve, `literal` joins the section text
  without substituting anything.
- `reset` clears the plugin's assembly cache and returns the same value as
  `preview`, behind the page's **Refresh** control.

The Host keeps the last 32 assemblies, keyed by agent id, by the assembly's scope
key, or by the deployment scope, because the preview must compare the text before
and after the rules. The cache is derived state; nothing is persisted.

Every section the assembly returned is listed, changed or not; nothing is folded
away. Each preview section is marked changed, removed, or unchanged.

The rendered prompt is shown as the same sections in order, each with its name
beside the text that section contributes. The Host splits the render itself, so a
label sits exactly where its section starts; the page never guesses boundaries by
splitting on blank lines, which section text can contain. A section that renders
to nothing still gets its label, with an empty marker under it, because the joined
prompt has no characters to show but the section is part of the assembly. The
block opens by default; its own summary collapses it. **Copy** copies the joined
text alone, without labels, so what lands on the clipboard is the text the model
receives. A preview from a Host that does not split the render falls back to one
unlabelled block holding that text, so an older bundle never shows an empty
block.

The page reports
**superseded** instead of a diff when the sections `assemble()` returned are not
the array this plugin's listener last returned. Two causes produce that: a preset
registers its persona with `complete: true` and the registry restores it after
the waterfall, or another plugin rewrites the prompt after this listener. The
Host cannot tell which one it is, so the page names both possibilities.

A preview without a session says `deployment scope: no session, no step tool
selection, and no agent preset`. It is not the text a session's request carries:
the preset decides part of the prompt, and a preset's sections reach an assembly
only through the agent composed from it. Pick a session in the target list to see
that agent type's prompt; each option shows the session title and its preset. A
session whose assembly has not been observed yet says so instead of reporting the
deployment scope.

When the transformed prompt cannot be rendered because a rule introduced an
unknown `{{variable}}`, the listener discards the transform and returns the
untransformed presentation, so a saved mistake cannot fail every request. The
page says the rules would not render and kept the prompt unchanged, and shows the
renderer's message.

The guard only blames a rule for a prompt that rendered before the rules ran. An
assembly that cannot render on its own keeps the rules applied: its persona may
reference a registered `{{model}}` that this scope cannot fill, which fails the
untransformed prompt in exactly the same way, so reverting would gain nothing.

The page still renders the prompt. A reference this assembly cannot fill is left in
the text as written, `{{model}}` and all, so the preview shows the actual prompt
text instead of an empty block. One muted line lists those references: a name the
assembly never registered, or a registered name with no value in this scope. A
section kept as written for a reason that names no reference, such as a
`{{}}` group with no name, is reported by section name instead. An unclosed `{{`
is literal prose to DSH's renderer and needs no note. A rule that removes the
reference clears the line.

The line does not claim a session would fill them. A session fills registered
variables; an unregistered name stays broken.

## Limits

- Rules change request text only. A provider that reviews requests or outputs on
  its own can still refuse; the bundle cannot change that.
- The `minimal` preset registers its persona with `complete: true`, which the
  registry restores after the waterfall. Rules do not reach that text, and the
  preview reports the outcome as superseded rather than showing a diff.
- Order among plugins that listen to `system-prompt/assemble` follows
  registration, newest first. A plugin that also prepends **after** this one runs
  ahead of it, so that plugin's rewrite is applied after these rules. A plugin
  that prepended **before** this one runs behind it, so these rules are applied
  after that plugin's rewrite. `dsh-ptc-plus` is registered before this bundle in
  the current profile, so it runs behind these rules.
- A listener can re-enter assembly instead of calling `next()`, which
  `dsh-ptc-plus` does while activating an agent. The inner pass applies these
  rules; the outer pass recognises the section array it already produced and
  returns it unchanged, so a rule is never applied twice to one assembly. This is
  measured, not assumed: applying the same rewrite twice would turn
  `You are a coding agent.` into `You are a coding agent, not a chatbot, not a
  chatbot.`
- The plugin rewrites section text contributed by other plugins, which
  `references/practices.md` discourages. No supported surface exposes another
  plugin's section text for editing, so the plugin takes the assembly waterfall
  deliberately. It changes sections only: never tools, never runtime contexts,
  never prompt variables.
- Replacing a section removes its text but not the tools those sections
  describe. A rule that empties `tool:bash` leaves the `bash` tool declared in
  the request without guidance. The preview shows the emptied section.
- An emptied section still counts as present for `complete: true`, and it keeps
  its label in the rendered view even though it contributes no text.
- The per-section labels come from the Host, which renders each section on its
  own and joins the results. A test asserts the non-empty parts join to the
  rendered text exactly, in both render modes; if those two ever disagreed, the
  labels would point at the wrong fragment.
- A prompt variable is filled from the assembly context. `{{model}}` and
  `{{provider}}` come from the step's model selection, so a deployment-scope
  preview, which has no request behind it, cannot fill them. The preview leaves
  that reference in the rendered text as written and names it under the preview.
  The same assembly reached by a real request fills it.
- Keeping a reference literal is the renderer's own `interpolate: false` mode. The
  bundle probes each section with the strict renderer and marks only the ones that
  fail, then renders once more with `renderPrompt`, so the join and the
  empty-section filtering are still DSH's, not a copy of them.
- The bundle judges a rule by rendering its result strictly. When the prompt it
  started from fails that strict render too, the failure is not the rule's: the
  rules are applied instead of reverting the prompt.
- The preview calls `assemble()`, which re-enters the live waterfall and runs
  other plugins' listeners, including the state changes they make on each
  assembly. It adds one ordinary assembly per call.
- The target and the substitution switch belong to the open page, not to the saved
  configuration: closing the page resets them, and neither changes what a request
  sends. Literal mode shows the section text as the registry holds it, which is
  not the text a request carries when that assembly could resolve its variables.
- A changed prompt invalidates the provider's prefix cache from the first changed
  token, so a rule that edits an early section costs cache reuse.
- The bundle adds no model requests, sends nothing anywhere, and keeps its
  configuration in the profile through the normal settings write path.

## Package layout

- `src/index.ts`: Config schema, waterfall listener, assembly cache, RPC channel,
  settings presentation policy.
- `src/rules.ts`: the pure transform, with no DSH, React, or DOM import.
- `src/constants.ts`: package name, entry id, channel, locale namespace, limits.
- `src/client.ts` and `src/client/`: the browser half.
- `locale/en.json`, `locale/zh.json`: display metadata and the page copy. The
  browser bundle inlines both dictionaries at build time.
- `lib/`: committed Host output (`index`, `rules`, `constants`) and the browser
  IIFE.

Build commands:

```text
npm install
npm run build      # tsc for the Host half, esbuild for the browser half
npm run typecheck
npm test           # build, typecheck the tests, then node --test
npm run check      # typecheck plus test
```

## Verification

MEASURED on 2026-12-02 with DSH 0.2.2-rc.5 sources and Node 24.22.1:

- `npm install`, `npm run build`, and `npm run typecheck` completed with no
  errors, and a fresh build reproduces the committed `lib/` byte for byte.
- `npm run check` passed 79 tests in five files, exit 0.
- The built `lib/client.js` is one classic-script IIFE with no top-level
  `import` or `export` and a single `__ModuleLoader__.load` call. Evaluating it
  twice in one `vm` context with a stub loader registered twice without throwing,
  and evaluating it with no `window` did not throw.
- The Host half loads on a real Cordis 4.1 `Context` with no `tools` service, and
  the browser half loads on a real `Context` with no `remote` service. A second
  `apply()` of the browser half on the same context does not collide with the
  locale registration.
- A listener that re-enters assembly, as `dsh-ptc-plus` does, sees each rule
  applied once.
- The built browser half registers one `plugins.bundle.config` entry whose
  `inject` face is a plain object carrying a form and a store, with no
  hook-shaped member. Mounting the registered component subscribes to both
  sources and unmounting disposes both; a published form or store snapshot
  reaches the rendered tree; the loading, unavailable and ready branches each
  render their own copy; Save writes the whole rule array with the revision
  captured at the first edit. Changing the preview target asks the store for the
  new session and for the deployment scope on the way back, and the copy and
  refresh controls stay reachable while the preview is empty. A rule still applies
  to an assembly that cannot render untouched, and the page reports the transformed
  prompt's failure once: an unfilled registered variable is kept as written and named
  in muted copy. A rule that repairs an unrenderable prompt leaves no note at all,
  and an untransformed failure never adds one. The literal mode joins the same
  sections without substituting any reference, the switch reloads the preview in
  both directions, every unchanged section renders, and a session's preset reaches
  the target label. These run the committed `lib/client.js` through
  its own `__ModuleLoader__` registration on a real Cordis `Context`, with a
  small hook runtime standing in for React and stub `slots`, `locale`,
  `configForms` and `connection` services. The installed renderer, the
  installed settings and Connection services, and React itself are not exercised
  by the suite; they were read, not run.

### Two earlier failures these tests now guard

1. Cordis resolves `ctx.<service>` through a Proxy trap. On a plugin fiber whose
   `inject` does not list the service, reading the property throws
   `cannot get property "<name>" without inject`; `ctx.get(name)` returns the
   service or `undefined` and never throws. The first implementation read
   `ctx.remote` in the browser half and `ctx.tools` in the Host half, so the page
   failed to load and the session preview failed. Both now use `ctx.get` and treat
   the service as optional.
2. Cordis registers a prepended listener newest-first, and a listener may re-enter
   assembly instead of calling `next()`. Without a guard the rules ran twice on
   that request. The listener now recognises the section array it already produced
   and returns it unchanged. Applying the same rewrite twice turns
   `You are a coding agent.` into `You are a coding agent, not a chatbot, not a
   chatbot.`, which is what the guard prevents.

### The panel that rendered nothing

On 2026-12-02 the user installed the bundle in the `desktop` profile and
reported that the settings section on the bundle's Plugins page rendered
nothing. Nothing in the section, not an error message.

The browser half now builds the panel the way the two bundles that already
render on that page do (`dsh-vision-tiler`, `auto-expand-thinking`). The slot's
`inject` face carries plain values, `{ configForm, store }`, and the panel owns
its React state: it reads each face with `getSnapshot()` in `useState` and
republishes from a `useEffect` subscription. The previous wiring injected a
`useSnapshot` function and had the component call it as a hook through props.
That is the suspected cause of the blank section, not a measured one: the live
page's error was never read, and the panel also differed in its state shape.

`apply` no longer subscribes to the configuration form, and no longer listens to
the `remote` `settings/document-updated` event. The settings service keeps its
own mirror invalidation and every `ConfigForm` subscribes to that mirror, so the
form still updates on another window's write; the plugin simply no longer keeps
a second subscription of its own.

One consequence of that: a write from another window updates the rules through
the form, but the Host status and the preview behind them are only re-read on
mount, after this page's own save or switch, and on Refresh. The rule list and
the reported results can disagree until one of those happens.

Not verified: the page after a reload, and a live request before and after a
rule. The bundle is installed in the `desktop` profile; opening the reloaded
page and sending one request are what would confirm the panel and the transform
end to end.
