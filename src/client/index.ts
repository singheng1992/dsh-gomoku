/**
 * Gomoku browser half, plugin entry: registers the gomoku left-sidebar panel,
 * its central main-panel page, and the gomoku dictionaries. The board state
 * lives in the module-level store, so panel switches never reset the game.
 * @module @singheng1992/dsh-gomoku/client
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pull the locale Context merge and the layout/sidebar slot
// declarations into this program without creating module-table requests.
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { GomokuView } from './GomokuView.tsx'
import { GomokuPanelIcon } from './GomokuPanelIcon.tsx'
import { NS, en, zh, type GomokuKey } from './locales.ts'
import { activateStore, disposeStore } from './store.ts'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** The gomoku panel copy. */
    gomoku: GomokuKey
  }
}

/** Shared by the left-sidebar launcher and the central main panel it opens. */
const PANEL_ID = 'gomoku' as MainPanelId

/** Required services: locale, slots, and main-panel navigation. */
export const inject = ['locale', 'slots', 'layout']

/**
 * Client plugin body: register the gomoku dictionaries and the
 * left-sidebar panel. Both registrations ride the slot service's effect
 * wrapper, so plugin unload removes the launcher and its page together.
 * @param ctx - client root context.
 */
export function apply(ctx: Context): void {
  activateStore()
  ctx.effect(() => disposeStore, 'gomoku: store lifecycle')
  ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'gomoku: dictionaries')
  const t = ctx.locale.bind(NS)
  ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
    locale: NS,
    inject: () => ({ onBack: () => { ctx.layout.selectPanel(null) } }),
  }, GomokuView))
  ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    // Between the plugin-market entry (1) and Schedules (10).
    order: 5,
    label: () => t('panel.label'),
    locale: NS,
  }, GomokuPanelIcon))
}
