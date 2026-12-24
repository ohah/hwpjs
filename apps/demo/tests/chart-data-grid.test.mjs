import assert from 'node:assert/strict';
import test from 'node:test';
import { installFormattingTestStyles } from './formatting-style-preload.mjs';
import { all, documentFixture } from './formatting-dialog-test-dom.ts';
const hooks = installFormattingTestStyles();
const { createChartDataTable, projectChartGrid } = await import('../src/chart-data-grid.ts');
hooks.deregister();

const text = (series, role, index, value) => ({ kind: 'string_cache', series, role, index, value });
const number = (series, role, index, value) => ({
  kind: 'numeric_cache',
  series,
  role,
  index,
  value,
});
/** Two series that each carry the same categories, as a chart file stores them. */
const points = [
  text(0, 'name', 0, '매출'),
  text(0, 'category', 0, '1월'),
  text(0, 'category', 1, '2월'),
  number(0, 'value', 0, '10'),
  number(0, 'value', 1, '20'),
  text(1, 'name', 0, '비용'),
  text(1, 'category', 0, '1월'),
  text(1, 'category', 1, '2월'),
  number(1, 'value', 0, '7'),
];
const editable = (point) => point.kind !== 'other';
/** An event that bubbled up to the table from one of its fields. */
function bubble(table, type, target, values) {
  const event = new Event(type, { cancelable: true });
  Object.defineProperties(event, {
    target: { value: target },
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value }])),
  });
  table.dispatchEvent(event);
  return event;
}
function table(rows = points) {
  const { doc, root } = documentFixture();
  const result = createChartDataTable(doc, rows, editable);
  root.append(result.element);
  const inputs = all(root).filter((node) => node.tagName === 'INPUT');
  for (const input of inputs) {
    input.focus = () => (doc.focused = input);
    input.select = () => {};
  }
  return { ...result, inputs, doc };
}

test('categories go down, series across, and a missing value stays an empty cell', () => {
  const { element, fields, inputs } = table();
  assert.deepEqual(
    inputs.map((input) => input.value),
    ['매출', '비용', '1월', '10', '7', '2월', '20'],
  );
  assert.equal(fields.length, points.length);
  assert.equal(all(element).filter((node) => node.tagName === 'TD').length, 4);
  assert.deepEqual(
    inputs.slice(2, 5).map((input) => input.getAttribute('aria-label')),
    ['항목 1 이름', '매출 · 1월', '비용 · 1월'],
  );
});

test('one field stands for the same category in every series', () => {
  const { fields } = table();
  assert.equal(fields[1], fields[6]);
  assert.notEqual(fields[1], fields[2]);
  fields[1].value = '정월';
  assert.deepEqual(
    fields.map((input) => input.value),
    ['매출', '정월', '2월', '10', '20', '비용', '정월', '2월', '7'],
  );
});

test('coordinates get a column for each axis under the name of their series', () => {
  const scatter = [0, 1].flatMap((series) => [
    text(series, 'name', 0, `점 ${series + 1}`),
    number(series, 'x', 0, '1'),
    number(series, 'y', 0, '2'),
    number(series, 'x', 1, '3'),
    number(series, 'y', 1, '4'),
  ]);
  const { element, inputs } = table(scatter);
  const heads = all(element).filter((node) => node.tagName === 'TH');
  assert.equal(heads[1].getAttribute('colspan'), '2');
  const labels = all(element).filter((node) => node.tagName === 'SPAN');
  assert.deepEqual(
    labels.map((node) => node.textContent),
    ['번호', '', 'X', 'Y', 'X', 'Y', '1', '2'],
  );
  assert.equal(inputs.length, 10);
});

test('arrow keys move within a column and leave composition alone', () => {
  const { element, fields, doc } = table();
  const press = (target, key, init = {}) => bubble(element, 'keydown', target, { key, ...init });
  press(fields[3], 'ArrowDown');
  assert.equal(doc.focused, fields[4]);
  doc.focused = null;
  press(fields[4], 'ArrowDown');
  press(fields[3], 'ArrowDown', { isComposing: true });
  press(fields[3], 'ArrowDown', { shiftKey: true });
  // The second series has no value in the next row.
  press(fields[8], 'ArrowDown');
  assert.equal(doc.focused, null);
  press(fields[2], 'ArrowUp');
  assert.equal(doc.focused, fields[1]);
});

test('cells copied from a spreadsheet fill the table from the focused cell', () => {
  const { element, fields } = table();
  const paste = (target, copied) =>
    bubble(element, 'paste', target, { clipboardData: { getData: () => copied } });
  const filled = paste(fields[1], '일월\t11\t8\r\n이월\t22\t9\r\n');
  assert.deepEqual(
    fields.map((input) => input.value),
    ['매출', '일월', '이월', '11', '22', '비용', '일월', '이월', '8'],
  );
  assert.equal(filled.defaultPrevented, true);
  // A single value is pasted by the field itself.
  assert.equal(paste(fields[3], '99').defaultPrevented, false);
});

test('points that do not make a table are refused', () => {
  const refused = [
    points.map(({ role: _role, ...point }) => point),
    points.map((point, i) => (i === 6 ? { ...point, value: '다른 달' } : point)),
    [...points, text(0, 'category', 0, '상위')],
    [...points, { ...points[3], role: 'unclassified', index: 9 }],
    points.filter((point) => point.role !== 'value'),
  ];
  for (const rows of refused) assert.equal(projectChartGrid(rows), null);
  assert.ok(projectChartGrid(points));
});
