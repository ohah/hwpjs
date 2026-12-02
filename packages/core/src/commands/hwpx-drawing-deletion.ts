import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

export type HwpxDrawingDeletionTarget = Readonly<{
  kind: 'drawing';
  section: number;
  drawingNode: number;
}>;
declare const drawingDeletionCapture: unique symbol;
export type HwpxDrawingDeletionCapture = Readonly<{ [drawingDeletionCapture]: true }>;

export function isHwpxDrawingDeletionAvailable(state: EditorState): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === 'hwpx' &&
    content.hwpxDrawingDeletionAvailable === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

export function matchesHwpxDrawingDeletionProjection(
  rows: readonly {
    section?: number;
    drawingNode?: number;
    anchorNode?: number;
    source?: { group_context?: unknown };
  }[],
  target: HwpxDrawingDeletionTarget,
): boolean {
  const candidates = rows.filter(
    (row) => row?.section === target.section && row.drawingNode === target.drawingNode,
  );
  if (candidates.length !== 1) return false;
  const [row] = candidates;
  return row.anchorNode === target.drawingNode && row.source?.group_context === null;
}

export function createHwpxDrawingDeletionEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxDrawingDeletion'
    | 'isHwpxDrawingDeletionCurrent'
    | 'applyHwpxDrawingDeletion'
    | 'releaseHwpxDrawingDeletion'
  >,
) {
  return {
    available: () => isHwpxDrawingDeletionAvailable(editor.getEditorState()),
    capture: editor.captureHwpxDrawingDeletion,
    current: editor.isHwpxDrawingDeletionCurrent,
    apply: editor.applyHwpxDrawingDeletion,
    release: editor.releaseHwpxDrawingDeletion,
  };
}
