import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { HwpxEquationDeletionTarget } from './hwpx-equation-deletion.ts';
export type Hwp5EquationColorTarget = HwpxEquationDeletionTarget;
export type Hwp5EquationColorChange = Readonly<{ expectedColorRgb: number; colorRgb: number }>;
declare const equationColorCapture: unique symbol;
export type Hwp5EquationColorCapture = Readonly<{ [equationColorCapture]: true; colorRgb: number }>;

export function isHwp5EquationColorAvailable(state: EditorState): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === 'hwp5' &&
    content.hwp5EquationColorAvailable === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}
export function createHwp5EquationColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwp5EquationColor'
    | 'isHwp5EquationColorCurrent'
    | 'applyHwp5EquationColor'
    | 'releaseHwp5EquationColor'
  >,
) {
  return {
    available: () => isHwp5EquationColorAvailable(editor.getEditorState()),
    capture: editor.captureHwp5EquationColor,
    current: editor.isHwp5EquationColorCurrent,
    apply: editor.applyHwp5EquationColor,
    release: editor.releaseHwp5EquationColor,
  };
}
