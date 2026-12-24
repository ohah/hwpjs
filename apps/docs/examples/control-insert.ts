import {
  INSERT_CONTROL_COMMAND,
  createParagraphSelection,
  getControlInsertAvailability,
  type ControlInsertOptions,
  type HeadlessEditor,
} from '@ohah/hwpjs';

/** 첫 본문 문단에 붙여 넣습니다. 단위는 1인치가 7200인 HWPUNIT입니다. */
export async function insertAtFirstParagraph(
  editor: HeadlessEditor,
  options: ControlInsertOptions,
) {
  const state = editor.getEditorState();
  const available = getControlInsertAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  const { format } = state.content as { format: 'hwp5' | 'hwpx' };
  // HWP5의 첫 문단은 구역과 단 정의가 두 자리를 차지합니다.
  const target =
    format === 'hwpx'
      ? await editor.getInlineObjectInsertTarget({ section: 0, paragraph: 1 }, 0)
      : createParagraphSelection(state, { section: 0, paragraph: 0, startUnit: 2 });
  return editor.dispatchCommand(INSERT_CONTROL_COMMAND, {
    target,
    selectionVersion: editor.getEditorState().stateVersion,
    options,
  });
}

export const examples: readonly ControlInsertOptions[] = [
  { kind: 'rectangle', box: { width: 8504, height: 5669, x: 14400, y: 21600 } },
  { kind: 'textbox', box: { width: 8504, height: 5669, inLine: true } },
  { kind: 'header', area: { width: 42520, height: 4252, pages: 'both' } },
];
