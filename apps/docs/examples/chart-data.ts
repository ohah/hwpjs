import { createHwp5ChartDataEditor, type HeadlessEditor } from '@ohah/hwpjs';

export async function editChartValue(editor: HeadlessEditor) {
  const tool = createHwp5ChartDataEditor(editor);
  if (!tool.presentation().enabled) return;
  const target = tool.targets()[0];
  if (!target) return;
  const capture = await tool.capture(target);
  const expected = capture.literals.series[0]?.values[0];
  if (expected === undefined) return;
  return tool.apply(capture, [{ value: { series: 0, category: 0, expected, value: '15' } }]);
}
