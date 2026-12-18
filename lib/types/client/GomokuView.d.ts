import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client';
/** Actions supplied by the main-panel registration. */
export interface GomokuViewInjected {
    /** Leave this global panel and return to the current conversation. */
    onBack: () => void;
}
/** The main-panel page's full component props: framework, actions, locale. */
export type GomokuViewProps = PropsRuntime<'main'> & InjectFace<GomokuViewInjected> & PropsLocale<'gomoku'>;
/** The gomoku main-panel page body. */
export declare function GomokuView({ t, onBack }: GomokuViewProps): import("react").JSX.Element;
