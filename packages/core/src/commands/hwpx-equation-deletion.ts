import type { HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState } from '../state/editor-state.ts';

export type HwpxEquationDeletionTarget = Readonly<{
  kind: 'equation';
  section: number;
  equationNode: number;
}>;
declare const equationDeletionCapture: unique symbol;
export type HwpxEquationDeletionCapture = Readonly<{ [equationDeletionCapture]: true }>;

export function isHwpxEquationDeletionAvailable(state: EditorState): boolean {
  const content = state.content as Record<string, unknown> | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    state.nativeHistoryRevision !== undefined &&
    content?.format === 'hwpx' &&
    content.hwpxEquationDeletionAvailable === true &&
    content.readOnly !== true &&
    !content.window &&
    content.limited !== true
  );
}

export interface HwpxEquationDeletionProjection {
  readonly paragraphs?: readonly {
    section?: number;
    text?: string;
    equations?: readonly { node?: number; unit?: number }[];
  }[];
}

export function matchesHwpxEquationDeletionProjection(
  content: HwpxEquationDeletionProjection | undefined,
  target: HwpxEquationDeletionTarget,
): boolean {
  if (!Array.isArray(content?.paragraphs)) return false;
  let matched = false;
  for (const paragraph of content.paragraphs) {
    if (paragraph?.section !== target.section || !Array.isArray(paragraph.equations)) continue;
    for (const equation of paragraph.equations) {
      if (equation?.node !== target.equationNode) continue;
      const unit = equation.unit;
      if (matched || !Number.isSafeInteger(unit) || unit < 0 || paragraph.text?.[unit] !== '\ufffc')
        return false;
      matched = true;
    }
  }
  return matched;
}

export function createHwpxEquationDeletionEditor(
  editor: Pick<
    HeadlessEditor,
    | 'getEditorState'
    | 'captureHwpxEquationDeletion'
    | 'isHwpxEquationDeletionCurrent'
    | 'applyHwpxEquationDeletion'
    | 'releaseHwpxEquationDeletion'
  >,
) {
  return {
    available: () => isHwpxEquationDeletionAvailable(editor.getEditorState()),
    capture: editor.captureHwpxEquationDeletion,
    current: editor.isHwpxEquationDeletionCurrent,
    apply: editor.applyHwpxEquationDeletion,
    release: editor.releaseHwpxEquationDeletion,
  };
}
