import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import {
  matchesHwpxDrawingDeletionProjection,
  matchesHwp5DrawingDeletionProjection,
  type Hwp5DrawingDeletionProjection,
  type Hwp5DrawingProjectionRow,
  type Hwp5DrawingRootRow,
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

export function isDrawingOutlineColorAvailable(
  state: EditorState,
  format: 'hwpx' | 'hwp5',
): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + 'DrawingOutlineColorAvailable'] === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}
type OutlineStroke = {
  stroke?: { color?: number | null; width?: number | null; style?: number | null };
};
export type HwpxDrawingOutlineColorProjection = HwpxDrawingDeletionProjection & {
  lines?: readonly (NonNullable<HwpxDrawingDeletionProjection['lines']>[number] & OutlineStroke)[];
};
export type Hwp5DrawingOutlineColorProjection = Hwp5DrawingDeletionProjection & {
  drawings?: readonly Hwp5DrawingProjectionRow[];
  hwp5Drawings?: readonly Hwp5DrawingRootRow[];
  lines?: readonly (NonNullable<Hwp5DrawingDeletionProjection['lines']>[number] & OutlineStroke)[];
};
export function projectedHwp5DrawingOutlineColor(
  content: Hwp5DrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
): number | null {
  if (
    !Array.isArray(content?.hwp5Drawings) ||
    !Array.isArray(content.lines) ||
    !matchesHwp5DrawingDeletionProjection(content.drawings, content.hwp5Drawings, target, content)
  )
    return null;
  const root = content.hwp5Drawings.find(
    (row) => row?.section === target.section && row.componentNode === target.drawingNode,
  );
  if (root?.source?.kind_id !== 0x246c696e) return null;
  const line = content.lines.find(
    (row) => row?.section === target.section && row.anchorNode === target.drawingNode,
  );
  return visibleColor(line);
}
export function projectedHwpxDrawingOutlineColor(
  content: HwpxDrawingOutlineColorProjection | undefined,
  target: HwpxDrawingOutlineColorTarget,
): number | null {
  if (!matchesHwpxDrawingDeletionProjection(content, target) || !Array.isArray(content?.lines))
    return null;
  const line = content.lines.find(
    (row) => row?.section === target.section && row.lineNode === target.drawingNode,
  );
  return visibleColor(line);
}
function visibleColor(line: (OutlineStroke & { state?: string }) | undefined): number | null {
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
    available: () => isDrawingOutlineColorAvailable(editor.getEditorState(), 'hwpx'),
    capture: editor.captureHwpxDrawingOutlineColor,
    current: editor.isHwpxDrawingOutlineColorCurrent,
    apply: editor.applyHwpxDrawingOutlineColor,
    release: editor.releaseHwpxDrawingOutlineColor,
  };
}

export function createHwp5DrawingOutlineColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5DrawingOutlineColor'
    | 'isHwp5DrawingOutlineColorCurrent'
    | 'applyHwp5DrawingOutlineColor'
    | 'releaseHwp5DrawingOutlineColor'
  >,
) {
  return {
    available: () => isDrawingOutlineColorAvailable(editor.getEditorState(), 'hwp5'),
    capture: editor.captureHwp5DrawingOutlineColor,
    current: editor.isHwp5DrawingOutlineColorCurrent,
    apply: editor.applyHwp5DrawingOutlineColor,
    release: editor.releaseHwp5DrawingOutlineColor,
  };
}

export type Hwp5DrawingOutlineColorTarget = HwpxDrawingOutlineColorTarget;
export type Hwp5DrawingOutlineColorCapture = HwpxDrawingOutlineColorCapture;
export type Hwp5DrawingOutlineColorChange = HwpxDrawingOutlineColorChange;
