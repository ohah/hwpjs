import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

export type HwpxPictureDeletionTarget = Readonly<{
  kind: 'picture';
  section: number;
  pictureNode: number;
}>;
declare const pictureDeletionCapture: unique symbol;
export type HwpxPictureDeletionCapture = Readonly<{ [pictureDeletionCapture]: true }>;

export type Hwp5PictureDeletionTarget = HwpxPictureDeletionTarget;
export type Hwp5PictureDeletionCapture = HwpxPictureDeletionCapture;

export function matchesHwp5PictureDeletionProjection(
  rows: readonly {
    section?: number;
    pictureNode?: number;
    recordNode?: number;
    source?: { picture_node?: number; component_node?: number };
  }[],
  target: Hwp5PictureDeletionTarget,
): boolean {
  const candidates = rows.filter(
    (row) => row?.section === target.section && row.recordNode === target.pictureNode,
  );
  if (candidates.length !== 1) return false;
  const [row] = candidates;
  return (
    row.source?.picture_node === target.pictureNode &&
    typeof row.pictureNode === 'number' &&
    Number.isInteger(row.pictureNode) &&
    row.pictureNode >= 0 &&
    row.pictureNode <= 0xffffffff &&
    row.pictureNode !== target.pictureNode &&
    row.source.component_node === row.pictureNode
  );
}

export function isPictureDeletionAvailable(state: EditorState, format: 'hwpx' | 'hwp5'): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + 'PictureDeletionAvailable'] === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

export function isHwpxPictureDeletionAvailable(state: EditorState): boolean {
  return isPictureDeletionAvailable(state, 'hwpx');
}

export function isHwp5PictureDeletionAvailable(state: EditorState): boolean {
  return isPictureDeletionAvailable(state, 'hwp5');
}

export function createHwpxPictureDeletionEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxPictureDeletion'
    | 'isHwpxPictureDeletionCurrent'
    | 'applyHwpxPictureDeletion'
    | 'releaseHwpxPictureDeletion'
  >,
) {
  return {
    available: () => isHwpxPictureDeletionAvailable(editor.getEditorState()),
    capture: editor.captureHwpxPictureDeletion,
    current: editor.isHwpxPictureDeletionCurrent,
    apply: editor.applyHwpxPictureDeletion,
    release: editor.releaseHwpxPictureDeletion,
  };
}

export function createHwp5PictureDeletionEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5PictureDeletion'
    | 'isHwp5PictureDeletionCurrent'
    | 'applyHwp5PictureDeletion'
    | 'releaseHwp5PictureDeletion'
  >,
) {
  return {
    available: () => isHwp5PictureDeletionAvailable(editor.getEditorState()),
    capture: editor.captureHwp5PictureDeletion,
    current: editor.isHwp5PictureDeletionCurrent,
    apply: editor.applyHwp5PictureDeletion,
    release: editor.releaseHwp5PictureDeletion,
  };
}
