/** Decorative icon for the gomoku entry in the left sidebar's panel list. */
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
// Type-only: pulls the sidebar panel-list declaration into this program.
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'

/**
 * Render a small board-and-stones glyph at the size the sidebar requests.
 * The sidebar owns the button and its accessible label, so the SVG is
 * decorative and inherits the row's current color in every theme.
 * @param props - the sidebar's icon share.
 * @returns the decorative gomoku glyph.
 */
export function GomokuPanelIcon({ size }: PropsRuntime<'sidebar.panellist'>) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M3 3h12v12H3zM7 3v12M11 3v12M3 7h12M3 11h12" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="7" cy="7" r="1.7" fill="currentColor" />
      <circle cx="11" cy="11" r="1.7" fill="currentColor" />
    </svg>
  )
}
