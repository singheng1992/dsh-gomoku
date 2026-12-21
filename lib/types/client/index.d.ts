/**
 * Gomoku browser half, plugin entry: registers the gomoku left-sidebar panel,
 * its central main-panel page, and the gomoku dictionaries. The board state
 * lives in the module-level store, so panel switches never reset the game.
 * @module @singheng1992/dsh-gomoku/client
 */
import type { Context } from '@deepseek-ai/cordis';
import { type GomokuKey } from './locales.ts';
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
    interface LocaleNamespaceMap {
        /** The gomoku panel copy. */
        gomoku: GomokuKey;
    }
}
/** Required services: locale, slots, and main-panel navigation. */
export declare const inject: string[];
/**
 * Client plugin body: register the gomoku dictionaries and the
 * left-sidebar panel. Both registrations ride the slot service's effect
 * wrapper, so plugin unload removes the launcher and its page together.
 * @param ctx - client root context.
 */
export declare function apply(ctx: Context): void;
