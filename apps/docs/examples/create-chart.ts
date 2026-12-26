import {
  CREATE_CHART_COMMAND,
  createParagraphSelection,
  getInlineObjectInsertAvailability,
  type HeadlessEditor,
} from '@ohah/hwpjs';

export async function createChartDocument(editor: HeadlessEditor) {
  await editor.createDocument({ format: 'hwpx' });
  const coordinates = { section: 0, paragraph: 0, startUnit: 0 };
  await editor.setSelection(createParagraphSelection(editor.getEditorState(), coordinates));
  const state = editor.getEditorState();
  const availability = getInlineObjectInsertAvailability(state, 'chart');
  if (!availability.enabled) throw Error(availability.reason);
  return editor.dispatchCommand(CREATE_CHART_COMMAND, {
    target: createParagraphSelection(state, coordinates),
    selectionVersion: state.stateVersion,
    options: {
      width: 20000,
      height: 12000,
      categories: ['가', '나', '다'],
      series: [{ name: '계열 1', values: [10, 20, 30] }],
    },
  });
}
