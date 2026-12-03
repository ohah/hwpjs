import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import {
  matchesHwpxDrawingDeletionProjection,
  type HwpxDrawingDeletionProjection,
  type HwpxDrawingDeletionTarget,
} from './hwpx-drawing-deletion.ts';
export type HwpxDrawingOutlineColorTarget = HwpxDrawingDeletionTarget;
export type HwpxDrawingOutlineColorChange = Readonly<{
  expectedColorRgb: number;
  colorRgb: number;
}>;
declare const drawingOutlineColorCapture: unique symbol;
export type HwpxDrawingOutlineColorCapture = Readonly<{
  [drawingOutlineColorCapture]: true;
  colorRgb: number;
}>;

export function isHwpxDrawingOutlineColorAvailable(state: EditorState): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === 'hwpx' &&
    content.hwpxDrawingOutlineColorAvailable === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}
type LineOutline = NonNullable<HwpxDrawingDeletionProjection['lines']>[number] & {
  stroke?: { color?: number | null; width?: number | null; style?: number | null };
};
export type HwpxDrawingOutlineColorProjection = HwpxDrawingDeletionProjection & {
  lines?: readonly LineOutline[];
};
export function projectedHwpxDrawingOutlineColor(
  content: HwpxDrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
): number | null {
  if (!matchesHwpxDrawingDeletionProjection(content, target) || !Array.isArray(content?.lines))
    return null;
  const line = content.lines.find(
    (row) => row?.section === target.section && row.lineNode === target.drawingNode,
  );
  if (line?.state !== 'located') return null;
  const { color, width, style } = line.stroke ?? {};
  return typeof color === 'number' &&
    Number.isSafeInteger(color) &&
    color >= 0 &&
    color <= 0xffffff &&
    typeof width === 'number' &&
    Number.isSafeInteger(width) &&
    width > 0 &&
    width <= 0xffffffff &&
    typeof style === 'number' &&
    Number.isSafeInteger(style) &&
    style >= 1 &&
    style <= 5
    ? color
    : null;
}
export function createHwpxDrawingOutlineColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingOutlineColor'
    | 'isHwpxDrawingOutlineColorCurrent'
    | 'applyHwpxDrawingOutlineColor'
    | 'releaseHwpxDrawingOutlineColor'
  >,
) {
  return {
    available: () => isHwpxDrawingOutlineColorAvailable(editor.getEditorState()),
    capture: editor.captureHwpxDrawingOutlineColor,
    current: editor.isHwpxDrawingOutlineColorCurrent,
    apply: editor.applyHwpxDrawingOutlineColor,
    release: editor.releaseHwpxDrawingOutlineColor,
  };
}
