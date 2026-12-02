/**
 * Prompt fragments: browser half.
 *
 * This file is bundled by esbuild into one classic-script IIFE. It registers
 * the page copy, reads the shared configuration form, and places the panel into
 * `plugins.bundle.config` under the package name, which is the slot key the
 * Plugins page looks up.
 *
 * The wiring is the one the bundles already rendering on that page use: the
 * slot's `inject` face carries plain values, the panel owns its React state and
 * reads both the form and the store through `getSnapshot`/`subscribe`. Nothing
 * injected is a function the panel calls as a hook.
 *
 * The guard at the bottom lets a disable/enable cycle or an HMR rebuild
 * evaluate this file a second time: every registration lives in `apply` and is
 * disposed with it, so `locale.register` never sees a duplicate namespace.
 */
import en from '../locale/en.json' with { type: 'json' }
import zh from '../locale/zh.json' with { type: 'json' }
import { ENTRY_ID, LOCALE_NS, PACKAGE_NAME } from './constants.ts'
import { createStore } from './client/controller.ts'
import type { ConfigForm, Store } from './client/controller.ts'
import { createPanel } from './client/panel.ts'
import type { PanelProps, ReactLike } from './client/panel.ts'

/** Cleanup callback returned by a client registration. */
type Disposable = () => void

/** The browser module loader entry point. */
interface ModuleLoader {
  load(registration: {
    id: string
    factory: (require: (name: string) => unknown) => ClientPlugin
  }): void
}

/** What the panel receives from the slot's `inject` face. */
interface InjectedFace {
  configForm: ConfigForm
  store: Store
}

/** Options accepted by `ctx.slots.register`. */
interface SlotOptions {
  name: string
  key: string
  locale: string
  inject: () => InjectedFace
}

/** The members the browser half reads from its context. */
interface ClientContext {
  slots: {
    inject(name: string, register: () => Disposable): Disposable
    register(options: SlotOptions, component: (props: PanelProps) => unknown): Disposable
  }
  locale: {
    register(namespace: string, dictionaries: Record<string, Record<string, string>>): Disposable
  }
  configForms: {
    get(entryId: string): ConfigForm
  }
  effect(execute: () => Disposable | void, label?: string): Disposable
  get(name: string): unknown
}

/** The client plugin the loader receives. */
interface ClientPlugin {
  inject: string[]
  apply(ctx: ClientContext): void
}

declare global {
  interface Window {
    __ModuleLoader__?: ModuleLoader
  }
}

/** Baseline dictionaries, inlined by esbuild from `locale/*.json`. */
const DICTIONARIES: Record<string, Record<string, string>> = {
  en: en.settings,
  zh: zh.settings,
}

/**
 * Browser plugin factory registered with the client module loader.
 * @param require Client module table resolver.
 * @returns The client plugin.
 */
function factory(require: (name: string) => unknown): ClientPlugin {
  const React = require('react') as ReactLike
  const Panel = createPanel(React)
  return {
    inject: ['slots', 'locale', 'configForms'],
    apply(ctx: ClientContext): void {
      const configForm = ctx.configForms.get(ENTRY_ID)
      const store = createStore(ctx, configForm)

      ctx.effect(
        () => ctx.locale.register(LOCALE_NS, DICTIONARIES),
        'prompt-fragments: dictionaries',
      )
      ctx.slots.inject('plugins.bundle.config', () => ctx.slots.register({
        name: 'plugins.bundle.config',
        key: PACKAGE_NAME,
        locale: LOCALE_NS,
        inject: () => ({ configForm, store }),
      }, Panel))
    },
  }
}

if (typeof window !== 'undefined' && window.__ModuleLoader__ !== undefined) {
  window.__ModuleLoader__.load({ id: PACKAGE_NAME, factory })
}
