import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { HwpxDrawingDeletionTarget } from './hwpx-drawing-deletion.ts';

export type HwpxTextboxInnerInsetsTarget = HwpxDrawingDeletionTarget;
export type HwpxTextboxInnerInsetsMargins = Readonly<{
  left: number;
  right: number;
  top: number;
  bottom: number;
}>;
export type HwpxTextboxInnerInsetsChange = Readonly<{
  expected: HwpxTextboxInnerInsetsMargins;
  margins: HwpxTextboxInnerInsetsMargins;
}>;
declare const textboxInnerInsetsCapture: unique symbol;
export type HwpxTextboxInnerInsetsCapture = Readonly<{
  [textboxInnerInsetsCapture]: true;
  margins: HwpxTextboxInnerInsetsMargins;
  width: number;
  height: number;
}>;

export function isHwpxTextboxInnerInsetsAvailable(state: EditorState): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === 'hwpx' &&
    content.hwpxTextboxInnerInsetsAvailable === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

type TextboxProjectionRow = {
  section?: number;
  drawingNode?: number;
  hostParagraph?: number;
  anchorUnit?: number;
  source?: { group_context?: unknown; drawing_node?: number; text?: unknown };
};
export interface HwpxTextboxInnerInsetsProjection {
  readonly rectangles?: readonly (TextboxProjectionRow & { anchorNode?: number })[];
  readonly drawings?: readonly TextboxProjectionRow[];
}
export function matchesHwpxTextboxInnerInsetsProjection(
  content: HwpxTextboxInnerInsetsProjection | undefined,
  target: HwpxTextboxInnerInsetsTarget,
): boolean {
  if (!Array.isArray(content?.rectangles) || !Array.isArray(content.drawings)) return false;
  const matches = (row: TextboxProjectionRow) =>
    row?.section === target.section && row.drawingNode === target.drawingNode;
  const rectangles = content.rectangles.filter(matches);
  const drawings = content.drawings.filter(matches);
  if (rectangles.length !== 1 || drawings.length !== 1) return false;
  const [rectangle] = rectangles;
  const [drawing] = drawings;
  return (
    rectangle.anchorNode === target.drawingNode &&
    rectangle.source?.group_context === null &&
    drawing.source?.drawing_node === target.drawingNode &&
    drawing.source.group_context === null &&
    drawing.source.text !== null &&
    typeof drawing.source.text === 'object' &&
    Number.isSafeInteger(rectangle.hostParagraph) &&
    rectangle.hostParagraph >= 0 &&
    rectangle.hostParagraph === drawing.hostParagraph &&
    Number.isSafeInteger(rectangle.anchorUnit) &&
    rectangle.anchorUnit >= 0 &&
    rectangle.anchorUnit === drawing.anchorUnit
  );
}

export function createHwpxTextboxInnerInsetsEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxTextboxInnerInsets'
    | 'isHwpxTextboxInnerInsetsCurrent'
    | 'applyHwpxTextboxInnerInsets'
    | 'releaseHwpxTextboxInnerInsets'
  >,
) {
  return {
    available: () => isHwpxTextboxInnerInsetsAvailable(editor.getEditorState()),
    capture: editor.captureHwpxTextboxInnerInsets,
    current: editor.isHwpxTextboxInnerInsetsCurrent,
    apply: editor.applyHwpxTextboxInnerInsets,
    release: editor.releaseHwpxTextboxInnerInsets,
  };
}
