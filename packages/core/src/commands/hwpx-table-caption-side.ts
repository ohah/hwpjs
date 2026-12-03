import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

export type HwpxTableCaptionSide = 'top' | 'bottom';
export type HwpxTableCaptionSideTarget = Readonly<{
  kind: 'table';
  section: number;
  tableNode: number;
}>;
export type HwpxTableCaptionSideChange = Readonly<{
  expected: HwpxTableCaptionSide;
  side: HwpxTableCaptionSide;
}>;
export type TableCaptionLateral = 'left' | 'right';
export type TableCaptionLateralChange = Readonly<{
  expected: TableCaptionLateral;
  side: TableCaptionLateral;
}>;
declare const tableCaptionLateralCapture: unique symbol;
export type TableCaptionLateralCapture = Readonly<{
  [tableCaptionLateralCapture]: true;
  captionNode: number;
  side: TableCaptionLateral;
}>;
declare const tableCaptionSideCapture: unique symbol;
export type HwpxTableCaptionSideCapture = Readonly<{
  [tableCaptionSideCapture]: true;
  captionNode: number;
  side: HwpxTableCaptionSide;
}>;

export function isTableCaptionSideAvailable(
  state: EditorState,
  format: 'hwpx' | 'hwp5',
  lateral = false,
): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + (lateral ? 'TableCaptionLateralAvailable' : 'TableCaptionSideAvailable')] ===
      true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

export interface HwpxTableCaptionSideProjection {
  readonly tables?: readonly {
    section?: number;
    tableNode?: number;
    partial?: boolean;
    createdTableIdentity?: unknown;
    captionParagraphs?: readonly number[];
    sourceCaption?: { caption_node?: number; list_node?: number; side?: number } | null;
  }[];
  readonly paragraphs?: readonly {
    section?: number;
    paragraph?: number;
    clipped?: boolean;
    tableCaption?: { tableNode?: number; captionNode?: number; listNode?: number };
  }[];
}
const uint = (n: unknown): n is number =>
  typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 0xffffffff;
function projectedTableCaption(
  content: HwpxTableCaptionSideProjection | undefined,
  target: HwpxTableCaptionSideTarget,
  format: 'hwpx' | 'hwp5',
  lateral: boolean,
): { captionNode: number; side: HwpxTableCaptionSide | TableCaptionLateral } | null {
  if (!Array.isArray(content?.tables) || !Array.isArray(content.paragraphs)) return null;
  const rows = content.tables.filter(
    (row) => row?.section === target.section && row.tableNode === target.tableNode,
  );
  if (rows.length !== 1) return null;
  const table = rows[0];
  const source = table.sourceCaption;
  const side = lateral
    ? source?.side === 0
      ? 'left'
      : source?.side === 1
        ? 'right'
        : null
    : source?.side === 2
      ? 'top'
      : source?.side === 3
        ? 'bottom'
        : null;
  if (
    table.partial ||
    table.createdTableIdentity != null ||
    !side ||
    !uint(source?.caption_node) ||
    !uint(source?.list_node) ||
    (format === 'hwp5' && source.caption_node !== source.list_node) ||
    !Array.isArray(table.captionParagraphs) ||
    !table.captionParagraphs.length
  )
    return null;
  const remaining = new Set(table.captionParagraphs);
  if (remaining.size !== table.captionParagraphs.length || !table.captionParagraphs.every(uint))
    return null;
  for (const paragraph of content.paragraphs) {
    if (paragraph?.section !== target.section) continue;
    const owner = paragraph.tableCaption;
    if (owner?.tableNode !== target.tableNode && owner?.captionNode !== source.caption_node)
      continue;
    if (
      paragraph.clipped ||
      owner?.tableNode !== target.tableNode ||
      owner.captionNode !== source.caption_node ||
      owner.listNode !== source.list_node ||
      !remaining.delete(paragraph.paragraph)
    )
      return null;
  }
  return remaining.size === 0 ? { captionNode: source.caption_node, side } : null;
}

export function projectedHwpxTableCaption(
  content: HwpxTableCaptionSideProjection | undefined,
  target: HwpxTableCaptionSideTarget,
  format: 'hwpx' | 'hwp5' = 'hwpx',
) {
  const projected = projectedTableCaption(content, target, format, false);
  return projected as { captionNode: number; side: HwpxTableCaptionSide } | null;
}
export function projectedTableCaptionLateral(
  content: HwpxTableCaptionSideProjection | undefined,
  target: HwpxTableCaptionSideTarget,
  format: 'hwpx' | 'hwp5',
) {
  const projected = projectedTableCaption(content, target, format, true);
  return projected as { captionNode: number; side: TableCaptionLateral } | null;
}
export function createHwpxTableCaptionSideEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxTableCaptionSide'
    | 'isHwpxTableCaptionSideCurrent'
    | 'applyHwpxTableCaptionSide'
    | 'releaseHwpxTableCaptionSide'
  >,
) {
  return {
    available: () => isTableCaptionSideAvailable(editor.getEditorState(), 'hwpx'),
    capture: editor.captureHwpxTableCaptionSide,
    current: editor.isHwpxTableCaptionSideCurrent,
    apply: editor.applyHwpxTableCaptionSide,
    release: editor.releaseHwpxTableCaptionSide,
  };
}

export function createHwp5TableCaptionSideEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5TableCaptionSide'
    | 'isHwp5TableCaptionSideCurrent'
    | 'applyHwp5TableCaptionSide'
    | 'releaseHwp5TableCaptionSide'
  >,
) {
  return {
    available: () => isTableCaptionSideAvailable(editor.getEditorState(), 'hwp5'),
    capture: editor.captureHwp5TableCaptionSide,
    current: editor.isHwp5TableCaptionSideCurrent,
    apply: editor.applyHwp5TableCaptionSide,
    release: editor.releaseHwp5TableCaptionSide,
  };
}

export type Hwp5TableCaptionSideTarget = HwpxTableCaptionSideTarget;
export type Hwp5TableCaptionSideCapture = HwpxTableCaptionSideCapture;
export type Hwp5TableCaptionSideChange = HwpxTableCaptionSideChange;
export type Hwp5TableCaptionSide = HwpxTableCaptionSide;

export function createHwpxTableCaptionLateralEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxTableCaptionLateral'
    | 'isHwpxTableCaptionLateralCurrent'
    | 'applyHwpxTableCaptionLateral'
    | 'releaseHwpxTableCaptionLateral'
  >,
) {
  return {
    available: () => isTableCaptionSideAvailable(editor.getEditorState(), 'hwpx', true),
    capture: editor.captureHwpxTableCaptionLateral,
    current: editor.isHwpxTableCaptionLateralCurrent,
    apply: editor.applyHwpxTableCaptionLateral,
    release: editor.releaseHwpxTableCaptionLateral,
  };
}

export function createHwp5TableCaptionLateralEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5TableCaptionLateral'
    | 'isHwp5TableCaptionLateralCurrent'
    | 'applyHwp5TableCaptionLateral'
    | 'releaseHwp5TableCaptionLateral'
  >,
) {
  return {
    available: () => isTableCaptionSideAvailable(editor.getEditorState(), 'hwp5', true),
    capture: editor.captureHwp5TableCaptionLateral,
    current: editor.isHwp5TableCaptionLateralCurrent,
    apply: editor.applyHwp5TableCaptionLateral,
    release: editor.releaseHwp5TableCaptionLateral,
  };
}
