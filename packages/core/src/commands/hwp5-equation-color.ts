import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { HwpxEquationDeletionTarget } from './hwpx-equation-deletion.ts';
export type Hwp5EquationColorTarget = HwpxEquationDeletionTarget;
export type Hwp5EquationColorChange = Readonly<{ expectedColorRgb: number; colorRgb: number }>;
declare const equationColorCapture: unique symbol;
export type Hwp5EquationColorCapture = Readonly<{ [equationColorCapture]: true; colorRgb: number }>;

export function isEquationColorAvailable(state: EditorState, format: 'hwp5' | 'hwpx'): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === format &&
    content[format + 'EquationColorAvailable'] === true &&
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
    available: () => isEquationColorAvailable(editor.getEditorState(), 'hwp5'),
    capture: editor.captureHwp5EquationColor,
    current: editor.isHwp5EquationColorCurrent,
    apply: editor.applyHwp5EquationColor,
    release: editor.releaseHwp5EquationColor,
  };
}

export function createHwpxEquationColorEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxEquationColor'
    | 'isHwpxEquationColorCurrent'
    | 'applyHwpxEquationColor'
    | 'releaseHwpxEquationColor'
  >,
) {
  return {
    available: () => isEquationColorAvailable(editor.getEditorState(), 'hwpx'),
    capture: editor.captureHwpxEquationColor,
    current: editor.isHwpxEquationColorCurrent,
    apply: editor.applyHwpxEquationColor,
    release: editor.releaseHwpxEquationColor,
  };
}

export type HwpxEquationColorTarget = Hwp5EquationColorTarget;
export type HwpxEquationColorCapture = Hwp5EquationColorCapture;
export type HwpxEquationColorChange = Hwp5EquationColorChange;
