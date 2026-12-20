import test from 'node:test';
import assert from 'node:assert/strict';
import { EditorState } from '../../src/state/editor-state.ts';
import {
  inlineObjectInsertMessage,
  getInlineObjectInsertAvailability,
  currentInlineObjectInsertCaret,
} from '../../src/commands/inline-object-insert.ts';
// @ts-ignore Same pure helper as the dialog.
import { hwp5EquationCellBox } from '../../../../web/preview/hwp5-equation-cell.mjs';
const target = {
  editorId: 'editor',
  documentId: 'doc',
  generation: 1,
  operationRevision: 2,
  viewRevision: 3,
  coordinateSpace: 'display',
  format: 'hwp5',
  owner: 'section:0:table:10:list:15',
  section: 0,
  paragraph: 2,
  startUnit: 0,
  endUnit: 0,
  affinity: 'forward',
} as const;
const reference = {
  kind: 'original',
  section: 0,
  id: '16',
  epoch: '2',
  scope: '2',
  row: 0,
  column: 0,
} as const;
const cell = {
  row: 0,
  column: 1,
  rowSpan: 1,
  columnSpan: 1,
  listNode: 15,
  paragraphs: [2],
  width: 12000,
  height: 3200,
  sourceMargin: { has_margin: false, margin: [99, 99, 99, 99] },
  layoutSource: { protected: false },
  sourceTextDirection: 0,
};
const table = {
  section: 0,
  tableNode: 10,
  partial: false,
  parentTableNode: null,
  cells: [cell],
  sourceGeometry: {
    locked: false,
    size_protected: false,
    has_caption: false,
    in_margin: [10, 30, 50, 70],
  },
  layoutSource: { object_flags: 0x6a2211, table_flags: 1 },
};
const row = {
  section: 0,
  paragraph: 2,
  text: '',
  currentReference: reference,
  editable: true,
  tableCell: { row: 0, column: 1, rowSpan: 1, columnSpan: 1, tableNode: 10, listNode: 15 },
};
const content = {
  format: 'hwp5',
  tables: [table],
  paragraphs: [row],
  equationInsertionAvailable: true,
  cellEquationInsertionAvailable: true,
  chartCreationAvailable: true,
};
function state(patch: Record<string, unknown> = {}) {
  return new EditorState({
    ...target,
    status: 'ready',
    stateVersion: 7,
    selection: target,
    nativeHistoryRevision: 4,
    nativeHistoryStats: { protocolVersion: 2 },
    content: { ...content, ...patch },
  } as any);
}
const request = {
  target,
  selectionVersion: 7,
  options: {
    script: 'x over y',
    width: 6000,
    height: 2000,
    baseLine: 85,
    baseUnit: 1000,
    version: 'Equation Version 60',
    font: 'HYhwpEQ',
    colorRgb: 0,
    lineMode: false,
  },
};
test('HWP5 equation keeps the original member reference and the effective cell box', () => {
  const s = state();
  assert.equal(getInlineObjectInsertAvailability(s, 'equation').enabled, true);
  assert.deepEqual(hwp5EquationCellBox(s.content, target), { width: 11960, height: 3080 });
  const own = { ...cell, sourceMargin: { has_margin: true, margin: [10, 20, 30, 40] } };
  assert.deepEqual(
    hwp5EquationCellBox({ ...content, tables: [{ ...table, cells: [own] }] }, target),
    { width: 11970, height: 3130 },
  );
  const msg = inlineObjectInsertMessage(request, s, 'equation');
  assert.equal(msg.kind, 'insert-equation');
  if (!('reference' in msg.request)) throw Error('expected current HWP5 reference');
  assert.equal((msg.request.reference as typeof reference).id, '16');
  assert.equal(msg.request.start, 0);
  assert.equal(getInlineObjectInsertAvailability(s, 'chart').enabled, false);
  assert.throws(
    () => currentInlineObjectInsertCaret(s, target, 7),
    /UnsupportedInlineObjectInsertOwner/,
  );
  assert.throws(
    () => inlineObjectInsertMessage({ ...request, selectionVersion: 6 }, s, 'equation'),
    /StaleInlineObjectInsertSelection/,
  );
});
test('HWP5 equation refuses ambiguous, protected, synthetic and unavailable cell owners', () => {
  for (const patch of [
    { cellEquationInsertionAvailable: undefined },
    { equationInsertionAvailable: false },
    { paragraphs: [{ ...row, text: '\ufffc' }] },
    { paragraphs: [{ ...row, createdCell: {} }] },
    { paragraphs: [{ ...row, currentReference: { ...reference, kind: 'generated' } }] },
    { tables: [table, table] },
    { tables: [{ ...table, partial: true }] },
    { tables: [{ ...table, parentTableNode: 4 }] },
    { tables: [{ ...table, cells: [cell, cell] }] },
    ...[
      { paragraphs: [3] },
      { paragraphs: [2, 3] },
      { columnSpan: 2 },
      { sourceTextDirection: 1 },
      { layoutSource: { protected: true } },
      { width: 40 },
      { height: 120 },
      { sourceMargin: null },
    ].map((c) => ({ tables: [{ ...table, cells: [{ ...cell, ...c }] }] })),
  ]) {
    const s = state(patch);
    assert.equal(
      getInlineObjectInsertAvailability(s, 'equation').enabled,
      false,
      JSON.stringify(patch),
    );
    assert.throws(() => inlineObjectInsertMessage(request, s, 'equation'));
  }
});

test('HWP5 chart admission uses its own engine support and the same current physical cell boundaries', () => {
  const caps = {
    cellChartInsertionAvailable: true,
    hwp5ChartCreateProfileVersion: 1,
    cellEquationInsertionAvailable: false,
  };
  const doc = state(caps);
  const chart = {
    target,
    selectionVersion: 7,
    options: {
      profile: 'spec24-registered-png-presentation-v1' as const,
      width: 9000,
      height: 2400,
      preview: { width: 300, height: 80 },
      categories: ['One', 'Two', 'Three'],
      series: [{ name: 'Own', values: [10, 20, 30] }],
    },
  };
  assert.equal(getInlineObjectInsertAvailability(doc, 'equation').enabled, false);
  assert.equal(getInlineObjectInsertAvailability(doc, 'chart').enabled, true);
  const msg = inlineObjectInsertMessage(chart, doc, 'chart');
  assert.equal(msg.kind, 'create-chart');
  assert('reference' in msg.request);
  assert.deepEqual({ ...(msg.request.reference as typeof reference) }, reference);
  assert.equal(msg.request.start, 0);
  for (const patch of [
    { cellChartInsertionAvailable: undefined },
    { paragraphs: [{ ...row, text: '\ufffc' }] },
    { tables: [table, table] },
    { tables: [{ ...table, parentTableNode: 0 }] },
    { tables: [{ ...table, sourceGeometry: { ...table.sourceGeometry, locked: true } }] },
    { tables: [{ ...table, cells: [{ ...cell, layoutSource: { protected: true } }] }] },
    { tables: [{ ...table, cells: [{ ...cell, rowSpan: 2 }] }] },
    { tables: [{ ...table, cells: [{ ...cell, listNode: 27 }] }] },
  ]) {
    const other = state({ ...caps, ...patch });
    assert.equal(getInlineObjectInsertAvailability(other, 'chart').enabled, false);
    assert.throws(() => inlineObjectInsertMessage(chart, other, 'chart'));
  }
});
