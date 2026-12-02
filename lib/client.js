"use strict";
(() => {
  // locale/en.json
  var en_default = {
    meta: {
      title: "Prompt fragments",
      description: "Rewrites chosen fragments of the assembled system prompt on every request with ordered rules edited on this page: replace a named section, or edit matched text, a block, or a whole section inside one. The bundle ships no rules, so a fresh install changes nothing. Rules cannot reach a preset whose persona registers a complete prompt. Rules apply at the assembly waterfall; another plugin that also listens there can run before or after this one depending on registration order, and a listener that re-enters assembly cannot double-apply these rules."
    },
    settings: {
      heading: "Prompt fragments",
      intro: "Rules apply to the assembled prompt from the next model request. Nothing below is written until you save, except the switch.",
      enableLabel: "Apply the configured rules",
      loading: "Loading settings…",
      unavailable: "The Host does not expose this plugin's settings. Enable the plugin and restart DSH.",
      readOnly: "This profile stores settings read-only; the plugin keeps its current configuration.",
      errorsHeading: "Problems with these rules",
      ruleError: "Rule {n}: {message}",
      rules: "Rules",
      addRule: "Add rule",
      addReplace: "Replace section",
      addRewrite: "Edit inside a section",
      emptyRules: "No rules yet. Add one to change the prompt.",
      summaryOff: "Rule {n} · off",
      summaryReplace: "Rule {n} · replace {section}",
      summaryRewrite: "Rule {n} · edit {section}",
      summaryRewriteAll: "Rule {n} · edit every section",
      enableRule: "Enable rule {n}",
      moveUp: "Move rule up",
      moveDown: "Move rule down",
      deleteRule: "Remove rule",
      action: "Action",
      actionReplace: "Replace section",
      actionRewrite: "Edit inside",
      section: "Section",
      sectionFilterHint: "Exact section name; leave empty to edit every section.",
      sectionRequiredHint: "Exact section name of the section to replace.",
      sectionRequired: "Choose a section to replace.",
      newText: "New text",
      newTextHint: "{section} is replaced; empty text removes the section.",
      replaceField: "Replace",
      find: "Find",
      findHint: "Literal text, or a regular expression when Match is Regex.",
      flags: "Flags",
      flagsHint: "Regular expressions only: i, m, s. Empty means case-sensitive.",
      flagsInvalid: "Use only i, m, and s.",
      replaceHint: "Empty deletes the match.",
      findRequired: "Enter the text to find.",
      match: "Match",
      matchText: "Text",
      matchRegex: "Regex",
      unit: "Unit",
      unitText: "Matched text",
      unitBlock: "Block",
      unitSection: "Section",
      braceWarning: "This text contains a double-brace prompt reference. An unregistered name makes the prompt unrenderable, and the rules are then skipped.",
      resultDisabled: "Result: this rule is off.",
      resultInvalid: "Result: this rule is invalid.",
      resultNoMatch: "Result: no match in this assembly.",
      resultReplace: "Result: {section} replaced in {sections}.",
      resultRewrite: "Result: {matches} replaced.",
      resultRewriteEmpty: "Result: {matches} removed.",
      sectionsOne: "1 section",
      sectionsMany: "{n} sections",
      matchesOne: "1 match",
      matchesMany: "{n} matches",
      save: "Save",
      saving: "Saving…",
      discard: "Discard",
      unsaved: "Unsaved changes",
      fixRules: "Fill in the highlighted fields before saving.",
      saveFailed: "The Host did not accept the change. Your draft was kept.",
      saveRefused: "Another window changed these settings. Your draft was kept; reload the page and reapply it.",
      switchRefused: "Another window changed these settings. The switch was not updated.",
      preview: "Preview",
      target: "Target",
      targetDeploymentOption: "deployment scope",
      targetDeployment: "Deployment scope: no session, no step tool selection, and no agent preset",
      targetSession: "this session: {title}",
      refresh: "Refresh",
      copyPrompt: "Copy rendered prompt",
      copied: "Copied",
      rendered: "Rendered prompt",
      previewUnavailable: "Preview needs the Host connection service. Rule editing still works.",
      previewLoading: "Loading preview…",
      previewEmpty: "No preview has been loaded yet.",
      unobservedSession: "No assembly has been observed for this session yet. Send a message in it, then refresh.",
      changed: "changed",
      unchanged: "unchanged",
      removed: "removed",
      superseded: "The prompt this session sends is not the one these rules produced.",
      supersededWhy: "A preset that registers a complete prompt, or another plugin that rewrites the prompt after this one, can cause this. The Host cannot tell which one it is.",
      supersededSections: "Sections the Host returned: {names}",
      noLiveAssembly: "No live assembly has been observed for this scope yet.",
      notRenderable: "These rules would not render, so the Host kept the prompt unchanged: {message}",
      renderFailed: "The rendered prompt could not be built: {message}",
      everySection: "every section",
      leftAsWritten: "Left as written: {names}. This preview does not substitute them; a real request fills registered variables only.",
      renderVariables: "Substitute prompt variables",
      literalMode: "Section text is joined as written; no prompt variable is substituted.",
      literalSection: "Shown as written, not rendered: {names}.",
      resultAbsent: "No section named {section} is in this assembly.",
      resultUnchanged: "The section already has this text, so nothing changed.",
      emptySection: "empty section, no text"
    }
  };

  // locale/zh.json
  var zh_default = {
    meta: {
      title: "提示词片段",
      description: "按此页编辑的有序规则，在每次请求时改写组装好的系统提示词片段：可替换指定 section，也可在某个 section 内改写匹配文本、整块或整个 section。插件不带任何规则，新装时不会改动提示词。规则无法作用于以 complete 方式注册完整提示词的预设。规则在提示词装配的 waterfall 上执行；同样监听该处的另一个插件按注册顺序可能先于或后于本插件运行，而会重新进入装配的监听器不会重复应用这些规则。"
    },
    settings: {
      heading: "提示词片段",
      intro: "规则从下一次模型请求开始作用于组装好的提示词。除开关外，下方的改动在保存前不会写入。",
      enableLabel: "应用已配置的规则",
      loading: "正在加载设置…",
      unavailable: "当前 Host 没有提供此插件的设置。请启用插件并重启 DSH。",
      readOnly: "当前配置档以只读方式存储设置；插件保持现有配置。",
      errorsHeading: "这些规则存在问题",
      ruleError: "规则 {n}：{message}",
      rules: "规则",
      addRule: "添加规则",
      addReplace: "替换 section",
      addRewrite: "在 section 内改写",
      emptyRules: "还没有规则。添加一条即可改写提示词。",
      summaryOff: "规则 {n} · 已关闭",
      summaryReplace: "规则 {n} · 替换 {section}",
      summaryRewrite: "规则 {n} · 改写 {section}",
      summaryRewriteAll: "规则 {n} · 改写所有 section",
      enableRule: "启用规则 {n}",
      moveUp: "上移规则",
      moveDown: "下移规则",
      deleteRule: "删除规则",
      action: "动作",
      actionReplace: "替换 section",
      actionRewrite: "在内部改写",
      section: "Section",
      sectionFilterHint: "精确的 section 名称；留空则改写所有 section。",
      sectionRequiredHint: "要替换的 section 的精确名称。",
      sectionRequired: "请选择要替换的 section。",
      newText: "新文本",
      newTextHint: "{section} 会被替换；文本留空则删除该 section。",
      replaceField: "替换为",
      find: "查找",
      findHint: "字面文本；当“匹配方式”为“正则”时为正则表达式源。",
      flags: "标志",
      flagsHint: "仅用于正则：i、m、s。留空表示区分大小写。",
      flagsInvalid: "只能使用 i、m、s。",
      replaceHint: "留空则删除匹配内容。",
      findRequired: "请输入要查找的文本。",
      match: "匹配方式",
      matchText: "文本",
      matchRegex: "正则",
      unit: "范围",
      unitText: "匹配文本",
      unitBlock: "整块",
      unitSection: "整个 section",
      braceWarning: "文本中含有双花括号的提示词引用。名称未注册时提示词将无法渲染，此时规则会被跳过。",
      resultDisabled: "结果：该规则已关闭。",
      resultInvalid: "结果：该规则无效。",
      resultNoMatch: "结果：在当前装配中没有匹配。",
      resultReplace: "结果：{section} 已替换，涉及 {sections}。",
      resultRewrite: "结果：替换了 {matches}。",
      resultRewriteEmpty: "结果：删除了 {matches}。",
      sectionsOne: "1 个 section",
      sectionsMany: "{n} 个 section",
      matchesOne: "1 处匹配",
      matchesMany: "{n} 处匹配",
      save: "保存",
      saving: "正在保存…",
      discard: "放弃修改",
      unsaved: "有未保存的修改",
      fixRules: "请先填写标出的字段再保存。",
      saveFailed: "Host 未接受该修改。草稿已保留。",
      saveRefused: "另一个窗口修改了这些设置。草稿已保留；请刷新页面后重新应用。",
      switchRefused: "另一个窗口修改了这些设置，开关未更新。",
      preview: "预览",
      target: "目标",
      targetDeploymentOption: "部署范围",
      targetDeployment: "部署范围：没有会话，没有经过步骤的工具选择，也没有代理预设",
      targetSession: "本次会话：{title}",
      refresh: "刷新",
      copyPrompt: "复制渲染后的提示词",
      copied: "已复制",
      rendered: "渲染后的提示词",
      previewUnavailable: "预览需要 Host 的 connection 服务。规则编辑仍然可用。",
      previewLoading: "正在加载预览…",
      previewEmpty: "尚未加载预览。",
      unobservedSession: "尚未观察到该会话的装配。请先在该会话中发送消息，然后刷新。",
      changed: "已更改",
      unchanged: "未更改",
      removed: "已删除",
      superseded: "此会话实际发送的提示词不是这些规则产生的那一份。",
      supersededWhy: "原因可能是某个预设以 complete 方式注册了完整提示词，也可能是另一个插件在本插件之后改写了提示词。Host 无法区分是哪一种。",
      supersededSections: "Host 返回的 section：{names}",
      noLiveAssembly: "尚未观察到该范围的实时装配。",
      notRenderable: "这些规则会让提示词无法渲染，因此保留了原提示词：{message}",
      renderFailed: "无法构建渲染后的提示词：{message}",
      everySection: "所有 section",
      leftAsWritten: "按原样保留：{names}。预览不替换它们；真实请求只会填入已注册且有值的变量。",
      renderVariables: "替换提示词变量",
      literalMode: "按原样拼接 section 文本，不替换任何提示词变量。",
      literalSection: "按原样显示，未渲染：{names}。",
      resultAbsent: "当前装配中没有名为 {section} 的 section。",
      resultUnchanged: "该 section 的文本已经是这个内容，没有变化。",
      emptySection: "空 section，没有文本"
    }
  };

  // src/constants.ts
  var PACKAGE_NAME = "@local/dsh-prompt-fragments";
  var ENTRY_ID = "prompt-fragments";
  var RPC_CHANNEL = "/prompt-fragments";
  var LOCALE_NS = "promptFragments";
  var LIMITS = Object.freeze({
    /** Assemblies kept for the preview; the oldest entry is evicted past this. */
    cacheEntries: 32
  });

  // src/client/controller.ts
  function errorMessage(error) {
    return error instanceof Error ? error.message : String(error);
  }
  function draftRule(rule) {
    return {
      enabled: rule.enabled !== false,
      action: rule.action === "rewrite" ? "rewrite" : "replace",
      section: typeof rule.section === "string" ? rule.section : "",
      text: typeof rule.text === "string" ? rule.text : "",
      match: rule.match === "regex" ? "regex" : "text",
      find: typeof rule.find === "string" ? rule.find : "",
      flags: typeof rule.flags === "string" ? rule.flags : "",
      unit: rule.unit === "block" || rule.unit === "section" ? rule.unit : "text",
      replace: typeof rule.replace === "string" ? rule.replace : ""
    };
  }
  function createStore(ctx, form) {
    const listeners = /* @__PURE__ */ new Set();
    let busyCount = 0;
    const connectionOf = () => ctx.get("connection");
    let state = {
      busy: false,
      message: void 0,
      status: void 0,
      preview: void 0,
      previewAvailable: connectionOf() !== void 0
    };
    const publish = (patch) => {
      state = { ...state, ...patch, previewAvailable: connectionOf() !== void 0 };
      for (const listener of [...listeners]) listener();
    };
    const begin = () => {
      busyCount += 1;
      publish({ busy: true });
    };
    const end = () => {
      busyCount -= 1;
      if (busyCount <= 0) {
        busyCount = 0;
        publish({ busy: false });
      }
    };
    const call = async (endpoint, payload) => {
      const connection = connectionOf();
      if (connection === void 0) throw new Error("connection-unavailable");
      const result = await connection.rpc.call(RPC_CHANNEL, endpoint, payload);
      if (!result.ok) throw new Error(result.error.message);
      return result.value;
    };
    const refreshStatus = async () => {
      if (connectionOf() === void 0) {
        publish({ status: void 0, message: void 0 });
        return;
      }
      begin();
      try {
        const value = await call("status", {});
        publish({ status: value, message: void 0 });
      } catch (error) {
        publish({ message: errorMessage(error) });
      } finally {
        end();
      }
    };
    const load = async (endpoint, sessionId, render) => {
      if (connectionOf() === void 0) {
        publish({ preview: void 0 });
        return;
      }
      begin();
      try {
        const value = await call(endpoint, {
          ...sessionId === void 0 ? {} : { sessionId },
          render
        });
        publish({ preview: value, message: void 0 });
      } catch (error) {
        publish({ preview: void 0, message: errorMessage(error) });
      } finally {
        end();
      }
    };
    const write = async (operation) => {
      begin();
      try {
        const accepted = await operation();
        return accepted ? "saved" : "refused";
      } catch (error) {
        publish({ message: errorMessage(error) });
        return "failed";
      } finally {
        end();
      }
    };
    return {
      getSnapshot: () => state,
      subscribe(listener) {
        const first = listeners.size === 0;
        listeners.add(listener);
        if (first) void refreshStatus();
        return () => {
          listeners.delete(listener);
        };
      },
      loadPreview(sessionId, render = "variables") {
        return load("preview", sessionId, render);
      },
      refreshPreview(sessionId, render = "variables") {
        return load("reset", sessionId, render);
      },
      async setEnabled(value) {
        const outcome = await write(() => form.set("enabled", value));
        if (outcome === "saved") await refreshStatus();
        return outcome;
      },
      async saveRules(rules, expectedRevision) {
        const outcome = await write(() => form.mutate([{ op: "set", path: ["rules"], value: rules }], expectedRevision));
        if (outcome === "saved") await refreshStatus();
        return outcome;
      }
    };
  }

  // src/rules.ts
  var FLAG_PATTERN = /^[ims]*$/;
  var ACTIONS = ["replace", "rewrite"];
  var MATCHES = ["text", "regex"];
  var UNITS = ["text", "block", "section"];
  function text(value) {
    return typeof value === "string" ? value : "";
  }
  function errorMessage2(error) {
    return error instanceof Error ? error.message : String(error);
  }
  function includes(list, value) {
    return list.includes(value);
  }
  function prepare(input) {
    const action = input.action === void 0 ? "replace" : text(input.action);
    if (!includes(ACTIONS, action)) {
      return { ok: false, message: `unknown action "${action}" (expected replace or rewrite)` };
    }
    const section = text(input.section);
    if (action === "replace") {
      if (section === "") return { ok: false, message: "a replace rule needs a section name" };
      return {
        ok: true,
        rule: {
          action: "replace",
          section,
          text: text(input.text),
          match: "text",
          find: "",
          unit: "text",
          replace: "",
          regex: void 0
        }
      };
    }
    const find = text(input.find);
    if (find === "") return { ok: false, message: "a rewrite rule needs text to find" };
    const match = input.match === void 0 ? "text" : text(input.match);
    if (!includes(MATCHES, match)) {
      return { ok: false, message: `unknown match mode "${match}" (expected text or regex)` };
    }
    const unit = input.unit === void 0 ? "text" : text(input.unit);
    if (!includes(UNITS, unit)) {
      return { ok: false, message: `unknown unit "${unit}" (expected text, block, or section)` };
    }
    let regex;
    if (match === "regex") {
      const flags = text(input.flags);
      if (!FLAG_PATTERN.test(flags)) {
        return { ok: false, message: `unsupported regular expression flags "${flags}" (only i, m, and s are allowed)` };
      }
      try {
        regex = new RegExp(find, `${flags}g`);
      } catch (error) {
        return { ok: false, message: errorMessage2(error) };
      }
    }
    return {
      ok: true,
      rule: {
        action: "rewrite",
        section,
        text: "",
        match,
        find,
        unit,
        replace: text(input.replace),
        regex
      }
    };
  }
  function findFrom(source, rule, from) {
    if (rule.regex === void 0) {
      const index = source.indexOf(rule.find, from);
      return index < 0 ? void 0 : { start: index, end: index + rule.find.length };
    }
    rule.regex.lastIndex = from;
    const match = rule.regex.exec(source);
    return match === null ? void 0 : { start: match.index, end: match.index + match[0].length };
  }
  function blockSpan(source, matchStart, matchEnd) {
    const separatorBefore = source.slice(0, matchStart).lastIndexOf("\n\n");
    let start = separatorBefore < 0 ? 0 : separatorBefore + 2;
    let end = source.indexOf("\n\n", matchEnd);
    if (end < 0) end = source.length;
    if (end < start) end = start;
    while (start < end && source.charCodeAt(start) === 10) start += 1;
    while (end > start && source.charCodeAt(end - 1) === 10) end -= 1;
    return { start, end };
  }
  function replaceSpan(source, span, replacement) {
    return source.slice(0, span.start) + replacement + source.slice(span.end);
  }
  function deleteBlock(source, span) {
    const before = source.slice(0, span.start);
    const after = source.slice(span.end);
    const following = /^\n*/.exec(after)?.[0] ?? "";
    const preceding = /\n*$/.exec(before)?.[0] ?? "";
    const beforeContent = before.slice(0, before.length - preceding.length);
    if (following.length > 0) {
      const afterContent = after.slice(following.length);
      if (afterContent.length === 0) return beforeContent;
      if (beforeContent.length === 0) return before + afterContent;
      return beforeContent + "\n\n" + afterContent;
    }
    return beforeContent;
  }
  function rewriteSection(source, rule) {
    const first = findFrom(source, rule, 0);
    if (first === void 0) return void 0;
    if (rule.unit === "section") return { text: rule.replace, hits: 1 };
    if (rule.unit === "block") {
      const span = blockSpan(source, first.start, first.end);
      return {
        text: rule.replace === "" ? deleteBlock(source, span) : replaceSpan(source, span, rule.replace),
        hits: 1
      };
    }
    let current = source;
    let hits = 0;
    let cursor = 0;
    while (cursor <= current.length) {
      const match = findFrom(current, rule, cursor);
      if (match === void 0) break;
      current = replaceSpan(current, match, rule.replace);
      hits += 1;
      cursor = match.start + rule.replace.length + (match.end === match.start ? 1 : 0);
    }
    return hits === 0 ? void 0 : { text: current, hits };
  }
  function applyOne(sections, rule) {
    let hits = 0;
    let matched = 0;
    const next = sections.map((section) => {
      if (rule.section !== "" && section.name !== rule.section) return section;
      matched += 1;
      if (rule.action === "replace") {
        if (section.text === rule.text) return section;
        hits += 1;
        return { ...section, text: rule.text };
      }
      const rewritten = rewriteSection(section.text, rule);
      if (rewritten === void 0) return section;
      hits += rewritten.hits;
      return { ...section, text: rewritten.text };
    });
    return { sections: next, hits, matched };
  }
  function applyRules(sections, rules) {
    let current = [...sections];
    const report = [];
    rules.forEach((input, index) => {
      if (input.enabled === false) {
        report.push({ index, status: "no-match", hits: 0 });
        return;
      }
      const prepared = prepare(input);
      if (!prepared.ok) {
        report.push({ index, status: "invalid", hits: 0, error: prepared.message });
        return;
      }
      const applied = applyOne(current, prepared.rule);
      current = applied.sections;
      const status = applied.hits > 0 ? "applied" : applied.matched === 0 ? "absent" : prepared.rule.action === "replace" ? "unchanged" : "no-match";
      report.push({ index, status, hits: applied.hits });
    });
    return { sections: current, report };
  }

  // src/client/panel.ts
  var FLAG_PATTERN2 = /^[ims]*$/;
  var CSS = `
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
`;
  function createPanel(React) {
    const h = React.createElement;
    const useState = React.useState;
    const useEffect = React.useEffect;
    function RuleCard(props) {
      const { index, rule, open, t, disabled, problem, result, canUp, canDown } = props;
      const number = String(index + 1);
      const summary = !rule.enabled ? t("summaryOff", { n: number }) : rule.action === "replace" ? t("summaryReplace", { n: number, section: rule.section === "" ? t("everySection") : rule.section }) : rule.section === "" ? t("summaryRewriteAll", { n: number }) : t("summaryRewrite", { n: number, section: rule.section });
      const row = (label, control) => h("div", { className: "pf-row" }, h("span", { className: "pf-label" }, label), control);
      const radio = (name, value, checked, label, patch) => h(
        "label",
        { className: "pf-radio-label", key: value },
        h("input", {
          type: "radio",
          className: "pf-radio",
          name,
          value,
          checked,
          disabled,
          onChange: () => {
            props.onChange(patch);
          }
        }),
        h("span", null, label)
      );
      const textarea = (value, patch) => h("textarea", {
        className: "pf-textarea",
        rows: 3,
        spellCheck: false,
        value,
        disabled,
        onChange: (event) => {
          props.onChange(patch(event.target.value));
        }
      });
      const braceWarning = (value) => /\{\{/.test(value) ? h("p", { className: "pf-warn" }, t("braceWarning")) : null;
      const children = [
        h(
          "div",
          { className: "pf-card-head", key: "head" },
          h("input", {
            type: "checkbox",
            className: "pf-check",
            checked: rule.enabled,
            disabled,
            "aria-label": t("enableRule", { n: number }),
            onChange: (event) => {
              props.onChange({ enabled: event.target.checked });
            }
          }),
          h("button", {
            type: "button",
            className: "pf-summary",
            "aria-expanded": open,
            onClick: props.onToggle
          }, summary),
          h("button", {
            type: "button",
            className: "pf-btn pf-icon-btn",
            disabled: disabled || !canUp,
            "aria-label": t("moveUp"),
            title: t("moveUp"),
            onClick: props.onUp
          }, "↑"),
          h("button", {
            type: "button",
            className: "pf-btn pf-icon-btn",
            disabled: disabled || !canDown,
            "aria-label": t("moveDown"),
            title: t("moveDown"),
            onClick: props.onDown
          }, "↓"),
          h("button", {
            type: "button",
            className: "pf-btn pf-icon-btn",
            disabled,
            "aria-label": t("deleteRule"),
            title: t("deleteRule"),
            onClick: props.onDelete
          }, "×")
        )
      ];
      if (open) {
        children.push(row(t("action"), h(
          "div",
          { className: "pf-group" },
          radio("pf-action-" + index, "replace", rule.action === "replace", t("actionReplace"), { action: "replace" }),
          radio("pf-action-" + index, "rewrite", rule.action === "rewrite", t("actionRewrite"), { action: "rewrite" })
        )));
        children.push(row(t("section"), h(
          "div",
          { className: "pf-field" },
          h("input", {
            className: "pf-input",
            type: "text",
            list: "pf-section-names",
            spellCheck: false,
            value: rule.section,
            disabled,
            onChange: (event) => {
              props.onChange({ section: event.target.value });
            }
          }),
          h("p", { className: "pf-hint" }, rule.action === "replace" ? t("sectionRequiredHint") : t("sectionFilterHint"))
        )));
        if (rule.action === "replace") {
          children.push(row(t("newText"), h(
            "div",
            { className: "pf-field" },
            textarea(rule.text, (value) => ({ text: value })),
            h("p", { className: "pf-hint" }, t("newTextHint", { section: rule.section === "" ? t("everySection") : rule.section })),
            braceWarning(rule.text)
          )));
        } else {
          children.push(row(t("match"), h(
            "div",
            { className: "pf-group" },
            radio("pf-match-" + index, "text", rule.match === "text", t("matchText"), { match: "text" }),
            radio("pf-match-" + index, "regex", rule.match === "regex", t("matchRegex"), { match: "regex" })
          )));
          children.push(row(t("find"), h(
            "div",
            { className: "pf-field" },
            textarea(rule.find, (value) => ({ find: value })),
            h("p", { className: "pf-hint" }, t("findHint"))
          )));
          children.push(row(t("flags"), h(
            "div",
            { className: "pf-field" },
            h("input", {
              className: "pf-input pf-flags-input",
              type: "text",
              value: rule.flags,
              maxLength: 3,
              spellCheck: false,
              disabled,
              "aria-invalid": FLAG_PATTERN2.test(rule.flags) ? void 0 : true,
              onChange: (event) => {
                props.onChange({ flags: event.target.value });
              }
            }),
            h("p", { className: "pf-hint" }, t("flagsHint"))
          )));
          children.push(row(t("unit"), h(
            "div",
            { className: "pf-group" },
            radio("pf-unit-" + index, "text", rule.unit === "text", t("unitText"), { unit: "text" }),
            radio("pf-unit-" + index, "block", rule.unit === "block", t("unitBlock"), { unit: "block" }),
            radio("pf-unit-" + index, "section", rule.unit === "section", t("unitSection"), { unit: "section" })
          )));
          children.push(row(t("replaceField"), h(
            "div",
            { className: "pf-field" },
            textarea(rule.replace, (value) => ({ replace: value })),
            h("p", { className: "pf-hint" }, t("replaceHint")),
            braceWarning(rule.replace)
          )));
        }
        if (problem !== void 0) children.push(h("p", { className: "pf-error", role: "status" }, problem));
        if (result !== void 0 && problem === void 0) children.push(h("p", { className: "pf-result" }, result));
      }
      return h("div", { className: "pf-card" + (rule.enabled ? "" : " pf-card-off") }, ...children);
    }
    function Panel(props) {
      const t = typeof props.t === "function" ? props.t : (key) => key;
      const form = props.configForm;
      const store = props.store;
      const [formSnapshot, setFormSnapshot] = useState(() => form.getSnapshot());
      const [storeSnapshot, setStoreSnapshot] = useState(() => store.getSnapshot());
      const [draft, setDraft] = useState(void 0);
      const [openIndex, setOpenIndex] = useState(void 0);
      const [selected, setSelected] = useState("");
      const [renderVariables, setRenderVariables] = useState(true);
      const [saveError, setSaveError] = useState(void 0);
      const [copied, setCopied] = useState(false);
      const [addOpen, setAddOpen] = useState(false);
      useEffect(() => {
        setFormSnapshot(form.getSnapshot());
        return form.subscribe(() => {
          setFormSnapshot(form.getSnapshot());
        });
      }, [form]);
      useEffect(() => {
        setStoreSnapshot(store.getSnapshot());
        return store.subscribe(() => {
          setStoreSnapshot(store.getSnapshot());
        });
      }, [store]);
      useEffect(() => {
        void store.loadPreview(selected === "" ? void 0 : selected, renderVariables ? "variables" : "literal");
      }, [store, selected, renderVariables]);
      if (props.view !== "page") return null;
      const style = h("style", { dangerouslySetInnerHTML: { __html: CSS } });
      const panel = (children) => h("div", { className: "pf-panel" }, style, ...children);
      if (formSnapshot.status === "loading") {
        return panel([h("p", { className: "pf-muted", role: "status", key: "loading" }, t("loading"))]);
      }
      if (formSnapshot.status !== "ready") {
        return panel([h("p", { className: "pf-muted", role: "status", key: "unavailable" }, t("unavailable"))]);
      }
      const value = formSnapshot.value ?? {};
      const enabled = value.enabled !== false;
      const writable = formSnapshot.writable !== false;
      const acceptedRules = Array.isArray(value.rules) ? value.rules.map(draftRule) : [];
      const busy = storeSnapshot.busy;
      const preview = storeSnapshot.preview;
      const agents = storeSnapshot.status?.agents ?? [];
      const rules = draft?.rules ?? [...acceptedRules];
      const dirty = draft !== void 0;
      const locked = !writable || busy;
      const problemFor = (rule) => {
        if (!rule.enabled) return void 0;
        if (rule.action === "replace") return rule.section.trim() === "" ? t("sectionRequired") : void 0;
        if (rule.find === "") return t("findRequired");
        if (!FLAG_PATTERN2.test(rule.flags)) return t("flagsInvalid");
        return void 0;
      };
      const problems = rules.map(problemFor);
      const hasProblem = problems.some((problem) => problem !== void 0);
      const canSave = dirty && writable && !busy && !hasProblem;
      const plural = (value2, one, many) => t(value2 === 1 ? one : many, { n: String(value2) });
      const resultText = (rule, outcome) => {
        if (!rule.enabled) return t("resultDisabled");
        if (outcome === void 0) return void 0;
        if (outcome.status === "invalid") return t("resultInvalid");
        if (outcome.status === "absent") {
          return t("resultAbsent", { section: rule.section === "" ? t("everySection") : rule.section });
        }
        if (outcome.status === "unchanged") {
          return t("resultUnchanged", { section: rule.section === "" ? t("everySection") : rule.section });
        }
        if (outcome.status === "no-match") return t("resultNoMatch");
        if (rule.action === "replace") {
          return t("resultReplace", {
            section: rule.section === "" ? t("everySection") : rule.section,
            sections: plural(outcome.hits, "sectionsOne", "sectionsMany")
          });
        }
        const matches = plural(outcome.hits, "matchesOne", "matchesMany");
        return rule.replace === "" ? t("resultRewriteEmpty", { matches }) : t("resultRewrite", { matches });
      };
      const previewSections = preview !== void 0 && preview.scope !== "superseded" && preview.sections.length > 0 ? preview.sections : void 0;
      const sectionNames = previewSections?.map((section) => section.name) ?? [];
      const outcomeFor = (rule) => {
        if (previewSections === void 0) return void 0;
        const base = previewSections.map((section) => ({ name: section.name, text: section.before }));
        return applyRules(base, [rule]).report[0];
      };
      const edit = (next) => {
        setSaveError(void 0);
        setDraft({ rules: next, baseRevision: draft?.baseRevision ?? formSnapshot.revision });
      };
      const update = (index, patch) => {
        edit(rules.map((rule, position) => position === index ? { ...rule, ...patch } : rule));
      };
      const remove = (index) => {
        setOpenIndex(openIndex === void 0 ? void 0 : openIndex === index ? void 0 : openIndex > index ? openIndex - 1 : openIndex);
        edit(rules.filter((_rule, position) => position !== index));
      };
      const move = (index, delta) => {
        const target2 = index + delta;
        if (target2 < 0 || target2 >= rules.length) return;
        const next = [...rules];
        const [moved] = next.splice(index, 1);
        next.splice(target2, 0, moved);
        setOpenIndex(target2);
        edit(next);
      };
      const addRule = (action) => {
        const next = [...rules, draftRule({ action })];
        edit(next);
        setOpenIndex(next.length - 1);
        setAddOpen(false);
      };
      const discard = () => {
        setDraft(void 0);
        setOpenIndex(void 0);
        setSaveError(void 0);
      };
      const save = () => {
        if (!canSave || draft === void 0) return;
        setSaveError(void 0);
        void store.saveRules(draft.rules, draft.baseRevision).then((outcome) => {
          if (outcome === "saved") {
            setDraft(void 0);
            void store.loadPreview(selected === "" ? void 0 : selected, renderVariables ? "variables" : "literal");
            return;
          }
          if (outcome === "refused") {
            const revision = form.getSnapshot().revision;
            setDraft((current) => current === void 0 ? current : { ...current, baseRevision: revision });
          }
          setSaveError(outcome === "refused" ? "saveRefused" : "saveFailed");
        });
      };
      const toggle = () => {
        if (locked) return;
        setSaveError(void 0);
        void store.setEnabled(!enabled).then((outcome) => {
          if (outcome !== "saved") {
            setSaveError(outcome === "refused" ? "switchRefused" : "saveFailed");
            return;
          }
          const revision = form.getSnapshot().revision;
          setDraft((current) => current === void 0 ? current : { ...current, baseRevision: revision });
          void store.loadPreview(selected === "" ? void 0 : selected, renderVariables ? "variables" : "literal");
        });
      };
      const refresh = () => {
        setCopied(false);
        void store.refreshPreview(selected === "" ? void 0 : selected, renderVariables ? "variables" : "literal");
      };
      const copy = () => {
        const value2 = preview?.rendered.after ?? "";
        const clipboard = navigator.clipboard;
        if (clipboard === void 0) return;
        void clipboard.writeText(value2).then(() => {
          setCopied(true);
        }, () => {
          setCopied(false);
        });
      };
      const isRenderNote = (note) => note.startsWith("not-renderable:") || note.startsWith("render-error:");
      const noteLine = (note, key) => {
        if (note === "no-live-assembly") return h("p", { className: "pf-muted", key }, t("noLiveAssembly"));
        if (note.startsWith("returned-sections:")) {
          return h("p", { className: "pf-muted", key }, t("supersededSections", { names: note.slice("returned-sections:".length) }));
        }
        if (note.startsWith("literal-variable:")) {
          return h(
            "p",
            { className: "pf-muted", key },
            t("leftAsWritten", { names: note.slice("literal-variable:".length) })
          );
        }
        if (note.startsWith("literal-section:")) {
          return h(
            "p",
            { className: "pf-muted", key },
            t("literalSection", { names: note.slice("literal-section:".length) })
          );
        }
        if (note.startsWith("not-renderable:")) {
          return h("p", { className: "pf-warn", role: "status", key }, t("notRenderable", { message: note.slice("not-renderable:".length) }));
        }
        if (note.startsWith("render-error:")) {
          return h("p", { className: "pf-warn", role: "status", key }, t("renderFailed", { message: note.slice("render-error:".length) }));
        }
        return h("p", { className: "pf-muted", key }, note);
      };
      const renderNotes = (preview?.notes ?? []).filter(isRenderNote);
      const otherNotes = (preview?.notes ?? []).filter((note) => !isRenderNote(note));
      const diagnostics = [];
      const statusErrors = storeSnapshot.status?.errors ?? [];
      if (statusErrors.length > 0) {
        diagnostics.push(h(
          "div",
          { className: "pf-errors", role: "status", key: "errors" },
          h("p", { className: "pf-section-title" }, t("errorsHeading")),
          ...statusErrors.map((error) => h(
            "p",
            { className: "pf-error", key: "error-" + error.index },
            t("ruleError", { n: String(error.index + 1), message: error.message })
          ))
        ));
      }
      if (storeSnapshot.message !== void 0) {
        diagnostics.push(h("p", { className: "pf-error", role: "status", key: "message" }, storeSnapshot.message));
      }
      for (const [index, note] of renderNotes.entries()) diagnostics.push(noteLine(note, index));
      if (!writable) {
        diagnostics.push(h("p", { className: "pf-note", role: "status", key: "readonly" }, t("readOnly")));
      }
      if (saveError !== void 0) {
        diagnostics.push(h("p", { className: "pf-error", role: "status", key: "save-error" }, t(saveError)));
      }
      let previewBody;
      if (!storeSnapshot.previewAvailable) {
        previewBody = h("p", { className: "pf-muted" }, t("previewUnavailable"));
      } else if (preview === void 0) {
        previewBody = h("p", { className: "pf-muted", role: "status" }, busy ? t("previewLoading") : t("previewEmpty"));
      } else if (preview.scope === "unobserved") {
        previewBody = h(
          "div",
          { className: "pf-preview-body" },
          h("p", { className: "pf-muted", role: "status" }, t("unobservedSession"))
        );
      } else if (preview.scope === "superseded") {
        previewBody = h(
          "div",
          { className: "pf-preview-body" },
          h("p", { className: "pf-note" }, t("superseded")),
          h("p", { className: "pf-muted" }, t("supersededWhy")),
          ...otherNotes.map(noteLine)
        );
      } else {
        const rows = [];
        for (const section of preview.sections) {
          const changed = section.before !== section.after;
          if (!changed) {
            rows.push(h(
              "p",
              { className: "pf-muted pf-unchanged", key: section.name },
              h("span", { className: "pf-diff-name" }, section.name),
              " · " + t("unchanged")
            ));
            continue;
          }
          rows.push(h(
            "div",
            { className: "pf-diff", key: section.name },
            h(
              "div",
              { className: "pf-diff-head" },
              h("span", { className: "pf-diff-name" }, section.name),
              h(
                "span",
                { className: "pf-badge " + (section.after === "" ? "pf-badge-removed" : "pf-badge-changed") },
                section.after === "" ? t("removed") : t("changed")
              )
            ),
            h("pre", { className: "pf-pre pf-pre-before" }, "- " + section.before),
            section.after === "" ? null : h("pre", { className: "pf-pre pf-pre-after" }, "+ " + section.after)
          ));
        }
        const sectionDiff = new Map(preview.sections.map((section) => [section.name, section]));
        const split = preview.rendered.parts ?? [];
        const unsplit = preview.rendered.parts === void 0 || split.length === 0 && preview.rendered.after !== "";
        const renderedParts = unsplit ? [h("pre", { className: "pf-pre", key: "render-unsplit" }, preview.rendered.after)] : split.map((part, index) => {
          const diff = sectionDiff.get(part.name);
          const changed = diff !== void 0 && diff.before !== diff.after;
          const removed = changed && part.text === "";
          return h(
            "div",
            { className: "pf-render-part", key: part.name + ":" + index },
            h(
              "div",
              { className: "pf-render-head" },
              h("span", { className: "pf-diff-name" }, part.name),
              changed ? h(
                "span",
                { className: "pf-badge " + (removed ? "pf-badge-removed" : "pf-badge-changed") },
                removed ? t("removed") : t("changed")
              ) : null
            ),
            part.text === "" ? h("p", { className: "pf-render-empty" }, t("emptySection")) : h("pre", { className: "pf-pre" }, part.text)
          );
        });
        previewBody = h(
          "div",
          { className: "pf-preview-body" },
          ...rows,
          h(
            "details",
            { className: "pf-details", open: true },
            h("summary", null, t("rendered")),
            h("div", { className: "pf-render" }, ...renderedParts)
          ),
          ...otherNotes.map(noteLine)
        );
      }
      const previewToolbar = storeSnapshot.previewAvailable ? h(
        "div",
        { className: "pf-toolbar" },
        h("button", {
          type: "button",
          className: "pf-btn",
          onClick: copy,
          disabled: (preview?.rendered.after ?? "") === ""
        }, copied ? t("copied") : t("copyPrompt")),
        h("button", { type: "button", className: "pf-btn", onClick: refresh, disabled: busy }, t("refresh"))
      ) : null;
      const selectedTitle = agents.find((agent) => agent.sessionId === selected)?.title ?? selected;
      const targetLine = preview !== void 0 && preview.scope === "deployment" ? t("targetDeployment") : selected === "" ? t("targetDeployment") : t("targetSession", { title: selectedTitle });
      const agentLabel = (agent) => agent.preset === void 0 ? agent.title : agent.title + " · " + agent.preset;
      const target = h(
        "div",
        { className: "pf-toolbar" },
        h("span", { className: "pf-label" }, t("target")),
        h(
          "select",
          {
            className: "pf-select",
            value: selected,
            disabled: busy,
            onChange: (event) => {
              setSelected(event.target.value);
              setCopied(false);
            }
          },
          h("option", { value: "" }, t("targetDeploymentOption")),
          ...agents.map((agent) => h("option", { value: agent.sessionId, key: agent.sessionId }, agentLabel(agent)))
        ),
        h(
          "label",
          { className: "pf-radio-label", key: "render" },
          h("input", {
            type: "checkbox",
            className: "pf-render-toggle",
            checked: renderVariables,
            disabled: busy,
            onChange: (event) => {
              setRenderVariables(event.target.checked);
              setCopied(false);
            }
          }),
          h("span", null, t("renderVariables"))
        )
      );
      const literalNotice = renderVariables ? null : h("p", { className: "pf-muted" }, t("literalMode"));
      const addMenu = h(
        "div",
        { className: "pf-menu" },
        h("button", {
          type: "button",
          className: "pf-btn",
          disabled: locked,
          "aria-expanded": addOpen,
          onClick: () => {
            setAddOpen(!addOpen);
          }
        }, t("addRule")),
        addOpen ? h(
          "div",
          { className: "pf-menu-list" },
          h("button", { type: "button", className: "pf-menu-item", onClick: () => {
            addRule("replace");
          } }, t("addReplace")),
          h("button", { type: "button", className: "pf-menu-item", onClick: () => {
            addRule("rewrite");
          } }, t("addRewrite"))
        ) : null
      );
      const cards = rules.length === 0 ? [h("p", { className: "pf-muted", key: "empty" }, t("emptyRules"))] : rules.map((rule, index) => h(RuleCard, {
        key: "rule-" + index,
        index,
        rule,
        open: openIndex === index,
        t,
        disabled: locked,
        problem: problems[index],
        result: resultText(rule, outcomeFor(rule)),
        canUp: index > 0,
        canDown: index < rules.length - 1,
        onToggle: () => {
          setOpenIndex(openIndex === index ? void 0 : index);
        },
        onChange: (patch) => {
          update(index, patch);
        },
        onDelete: () => {
          remove(index);
        },
        onUp: () => {
          move(index, -1);
        },
        onDown: () => {
          move(index, 1);
        }
      }));
      const footer = h(
        "div",
        { className: "pf-footer" },
        h(
          "button",
          { type: "button", className: "pf-btn pf-primary", disabled: !canSave, onClick: save },
          busy ? t("saving") : t("save")
        ),
        h("button", { type: "button", className: "pf-btn", disabled: !dirty || busy, onClick: discard }, t("discard")),
        dirty ? h("span", { className: "pf-muted" }, t("unsaved")) : null,
        hasProblem ? h("span", { className: "pf-warn" }, t("fixRules")) : null
      );
      return panel([
        h(
          "div",
          { className: "pf-header", key: "header" },
          h(
            "div",
            null,
            h("p", { className: "pf-title" }, t("heading")),
            h("p", { className: "pf-muted" }, t("intro"))
          ),
          h("button", {
            type: "button",
            role: "switch",
            className: "pf-switch" + (enabled ? " pf-switch-on" : ""),
            "aria-checked": enabled,
            "aria-label": t("enableLabel"),
            disabled: locked,
            onClick: toggle
          }, h("span", { className: "pf-knob" }))
        ),
        h(
          "datalist",
          { id: "pf-section-names", key: "sections" },
          ...sectionNames.map((name) => h("option", { key: name, value: name }))
        ),
        ...diagnostics,
        h(
          "div",
          { className: "pf-section-head", key: "rules-head" },
          h("p", { className: "pf-section-title" }, t("rules")),
          addMenu
        ),
        ...cards,
        footer,
        h(
          "div",
          { className: "pf-preview", key: "preview" },
          h("p", { className: "pf-section-title" }, t("preview")),
          target,
          h("p", { className: "pf-muted" }, targetLine),
          literalNotice,
          previewToolbar,
          previewBody
        )
      ]);
    }
    return Panel;
  }

  // src/client.ts
  var DICTIONARIES = {
    en: en_default.settings,
    zh: zh_default.settings
  };
  function factory(require2) {
    const React = require2("react");
    const Panel = createPanel(React);
    return {
      inject: ["slots", "locale", "configForms"],
      apply(ctx) {
        const configForm = ctx.configForms.get(ENTRY_ID);
        const store = createStore(ctx, configForm);
        ctx.effect(
          () => ctx.locale.register(LOCALE_NS, DICTIONARIES),
          "prompt-fragments: dictionaries"
        );
        ctx.slots.inject("plugins.bundle.config", () => ctx.slots.register({
          name: "plugins.bundle.config",
          key: PACKAGE_NAME,
          locale: LOCALE_NS,
          inject: () => ({ configForm, store })
        }, Panel));
      }
    };
  }
  if (typeof window !== "undefined" && window.__ModuleLoader__ !== void 0) {
    window.__ModuleLoader__.load({ id: PACKAGE_NAME, factory });
  }
})();
