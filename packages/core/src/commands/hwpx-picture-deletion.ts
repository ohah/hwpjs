import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

export type HwpxPictureDeletionTarget = Readonly<{
  kind: 'picture';
  section: number;
  pictureNode: number;
}>;
declare const pictureDeletionCapture: unique symbol;
export type HwpxPictureDeletionCapture = Readonly<{ [pictureDeletionCapture]: true }>;

export function isHwpxPictureDeletionAvailable(state: EditorState): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === 'hwpx' &&
    content.hwpxPictureDeletionAvailable === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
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
