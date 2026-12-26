import {
  CREATE_CHART_COMMAND,
  getInlineObjectInsertAvailability,
  type Hwp5ChartCreateOptions,
  type HeadlessEditor,
} from '@ohah/hwpjs';

declare const editor: HeadlessEditor;
declare const identity: string;
declare const options: Hwp5ChartCreateOptions;

// 여기부터 문서에 보입니다.
const target = await editor.getCreatedCellTextTarget(
  { section: 0, identity, row: 0, column: 1 },
  { startUnit: 0, endUnit: 0 },
);
const state = editor.getEditorState();
if (getInlineObjectInsertAvailability(state, 'chart', undefined, target).enabled) {
  const payload = { target, selectionVersion: state.stateVersion, options };
  const message = editor.getHwp5ChartCreatePreviewMessage(payload);
  await editor.readResource(message, { token: state.token });
  await editor.dispatchCommand(CREATE_CHART_COMMAND, payload);
}
