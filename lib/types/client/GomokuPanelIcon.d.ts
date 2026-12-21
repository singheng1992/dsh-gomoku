/** Decorative icon for the gomoku entry in the left sidebar's panel list. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
/**
 * Render a small board-and-stones glyph at the size the sidebar requests.
 * The sidebar owns the button and its accessible label, so the SVG is
 * decorative and inherits the row's current color in every theme.
 * @param props - the sidebar's icon share.
 * @returns the decorative gomoku glyph.
 */
export declare function GomokuPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>): import("react").JSX.Element;
