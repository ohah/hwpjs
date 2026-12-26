import type { CharacterFontLanguage, SelectionFormatting } from '@hwpjs/core';
import type { CharacterQuickCommand } from './character-quick-tool.ts';
import type { MarginCommand } from './margin-commands.ts';
import type { ObjectArrangeCommand } from './object-arrange-commands.ts';
/** UI boundary only: the app bridges these intents to PUBLIC editor/host APIs.
 * No snapshot is a command target. The bridge must capture/revalidate the core
 * selection token at dispatch, including pending composition and revision gates.
 */
export type DemoFramework = 'headless' | 'vanilla' | 'react' | 'svelte';
export type DemoCommand =
  | 'new-document'
  | 'save'
  | 'save-as'
  | 'print-preview'
  | 'insert-document'
  | 'block-selection'
  | 'table-cell-block'
  | 'table-cell-block-extend'
  | 'table-cell-merge'
  | 'table-cell-split'
  | 'table-cell-width-equal'
  | 'table-cell-height-equal'
  | 'undo'
  | 'redo'
  | 'cut'
  | 'copy'
  | 'paste'
  | 'find'
  | 'find-next'
  | 'replace'
  | 'format-copy'
  | 'insert-shape'
  | 'insert-image'
  | 'insert-table'
  | 'generated-table-insert-row-before'
  | 'generated-table-insert-row'
  | 'generated-table-delete-row'
  | 'generated-table-insert-column-before'
  | 'generated-table-insert-column'
  | 'generated-table-delete-column'
  | 'table-cell-properties'
  | 'delete-original-table'
  | 'table-cell-appearance'
  | 'table-cell-picture'
  | 'table-cell-background'
  | 'table-cell-border'
  | 'insert-chart'
  | 'insert-equation'
  | 'edit-chart-data'
  | 'delete-chart-object'
  | 'delete-picture-object'
  | 'delete-equation-object'
  | 'edit-equation-color'
  | 'edit-drawing-outline-color'
  | 'edit-drawing-outline-width'
  | 'edit-drawing-outline-style'
  | 'edit-drawing-fill-color'
  | 'delete-drawing-object'
  | 'edit-equation'
  | 'delete-note'
  | 'insert-footnote'
  | 'insert-endnote'
  | 'insert-link'
  | 'insert-symbol'
  | 'character-properties'
  | 'paragraph-properties'
  | 'paragraph-style'
  | 'narrow-line-spacing'
  | 'widen-line-spacing'
  | 'page-settings'
  | 'insert-page-break'
  | 'insert-column-break'
  | 'edit-page-restart'
  | 'paragraph-bullets'
  | 'paragraph-number'
  | 'paragraph-number-shape'
  | 'drop-cap'
  | 'restart-paragraph-number'
  | 'deepen-number'
  | 'raise-number'
  | 'move-paragraph-up'
  | 'move-paragraph-down'
  | 'object-properties'
  | 'select-behind-text-object'
  | 'select-group-object'
  | 'insert-header'
  | 'insert-footer'
  | 'page-area-options'
  | 'page-area-pages'
  | 'insert-page-number'
  | 'insert-new-number'
  | 'hide-page-parts'
  | 'column-settings'
  | 'page-border'
  | 'document-info'
  | 'make-contents'
  | 'cross-reference'
  | 'refresh-fields'
  | 'follow-link'
  | 'go-to'
  | 'outline-view'
  | 'outline-shape'
  | 'paragraph-outline'
  | 'section-break'
  | 'section-settings'
  | 'master-page'
  | 'toggle-marks'
  | 'toggle-grid'
  | 'toggle-transparent-lines'
  | 'insert-comment'
  | 'insert-caption'
  | 'insert-click-field'
  | 'insert-bookmark'
  | 'insert-date'
  | 'insert-dutmal'
  | 'insert-overlap'
  | 'table-sum'
  | 'table-average'
  | 'table-product'
  | 'table-fill'
  | 'table-divide'
  | 'table-join'
  | 'table-flip-rows'
  | 'table-flip-columns'
  | 'table-transpose'
  | 'object-group'
  | 'object-ungroup'
  | 'object-points'
  | 'object-turn'
  | 'object-turn-right'
  | 'object-turn-left'
  | 'object-flip-horizontal'
  | 'object-flip-vertical'
  | 'insert-band'
  | 'delete-comment'
  | 'delete-page-area'
  | 'word-count'
  | 'bold'
  | 'italic'
  | 'underline'
  | 'strike'
  | 'text-color'
  | 'font-name'
  | 'align-left'
  | 'align-center'
  | 'align-right'
  | 'align-justify'
  | 'align-distribute'
  | 'align-distribute-space'
  | 'toggle-paragraph-marks'
  | 'set-font-size'
  | 'set-zoom'
  | 'zoom-in'
  | 'zoom-out'
  | 'zoom-reset'
  | 'grow-font-size'
  | 'shrink-font-size'
  | CharacterQuickCommand
  | MarginCommand
  | ObjectArrangeCommand;
export type DemoAction =
  | { readonly command: Exclude<DemoCommand, 'set-font-size' | 'set-zoom' | 'font-name'> }
  | { readonly command: 'font-name'; readonly language?: CharacterFontLanguage | 'representative' }
  | { readonly command: 'set-font-size'; readonly points: number }
  | { readonly command: 'set-zoom'; readonly percent: number };
export interface ActionAvailability {
  readonly enabled: boolean;
  /** 표시용 선택 근거만. 실행 시 소유 Surface가 현재 범위를 다시 검증한다. */
  readonly surfaceSelection?: boolean;
  /** Required explanation when unavailable; the shell supplies a fallback. */
  readonly reason?: string;
  readonly pressed?: boolean | 'mixed';
}
/** A presentation projection supplied by the app, not a second editor state. */
export interface DemoShellState {
  readonly title: string;
  readonly status: string;
  readonly busy?: boolean;
  readonly documentLabel?: string;
  readonly pageLabel?: string;
  readonly selectionLabel?: string;
  readonly fontNames?: SelectionFormatting['fontNames'];
  readonly fontName?: string;
  readonly fontNameTitle?: string;
  readonly fontNameLanguage?: 'hangul';
  readonly fontSizePoints?: number;
  readonly fontSizeStatus?: 'single' | 'mixed' | 'unknown' | 'unavailable';
  readonly fontSizeHint?: string;
  readonly styleLabel?: string;
  readonly zoomPercent?: number;
  readonly actions?: Readonly<Partial<Record<DemoCommand, ActionAvailability>>>;
  readonly openFile?: ActionAvailability;
  readonly openFixture?: ActionAvailability;
}
/** Use the existing allowlisted catalog. Do not inject filesystem paths/URLs. */
export interface DemoFixture {
  readonly id: string;
  readonly name: string;
  readonly label?: string;
  /** File availability only; omitted preserves existing caller behavior. */
  readonly available?: boolean;
}
/** Trace is pre-redacted by the bridge. Never stringify editor payloads/passwords. */
export interface DemoTraceEntry {
  readonly event: string;
  readonly detail: string;
}
export interface DemoShellOptions {
  readonly framework: DemoFramework;
  /** Actual routes are owned by the app entry/build/server integrator. */
  readonly routes: Readonly<Record<DemoFramework, string>>;
  readonly fixtures: readonly DemoFixture[];
  readonly getState: () => DemoShellState;
  readonly onAction?: (action: DemoAction) => void | Promise<void>;
  readonly onOpenFile?: (file: File) => void | Promise<void>;
  readonly onOpenFixture?: (fixtureId: string) => void | Promise<void>;
  readonly onError?: (error: unknown) => void;
}
