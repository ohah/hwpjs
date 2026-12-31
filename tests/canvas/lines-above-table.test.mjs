import assert from 'node:assert/strict';
import test from 'node:test';
import { inlineTablesAboveTable } from '../../web/preview/below-host-floating-table-flow.mjs';
import {
  fitFollowingInlineTable,
  withLinesAboveTables,
} from '../../web/preview/lines-above-table.mjs';
import { measureWholeTableHost } from '../../web/preview/whole-table-host-flow.mjs';

const px = (units) => units / 75;
const table = (vertical_offset, anchorUnit = 0) => ({
  section: 0,
  tableNode: 9,
  hostParagraph: 0,
  anchorUnit,
  parentTableNode: null,
  pagination: { page_break: 'cell', cell_spacing: 0 },
  sourceGeometry: {
    geometry: { treat_as_character: false, vertical_offset },
    text_wrap: 1,
    vertical_relative: 2,
    vertical_alignment: 0,
    flow_with_text: true,
    allow_overlap: false,
  },
});
const paragraph = (text) => ({
  section: 0,
  paragraph: 0,
  text,
  paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 160 },
});
const measure = () => ({ width: 10, height: px(1000) });
const row = (number, units, kind = 'text') => ({
  kind,
  text: 'x',
  section: 0,
  paragraph: number,
  height: px(units),
  pageFitHeight: px(units - 600),
});
const order = (sequence) =>
  sequence.map((item) =>
    item.tableIndex !== undefined ? 'table' : `${item.paragraph ?? 'tables'}`,
  );

test('the mark of a floating table does not break the line that holds it', () => {
  const host = (offset) =>
    measureWholeTableHost(
      paragraph('  \ufffc 글'),
      [{ table: table(offset, 2), tableIndex: 0 }],
      600,
      measure,
      10,
      {},
    ).sequence;
  const [first, line] = host(0);
  assert.deepEqual(
    [first, line.text, line.floatingTableUnits],
    [{ tableIndex: 0 }, '  \ufffc 글', [2]],
  );
  // It ends above a table that begins 2,000 below, which takes nothing but the space of the line.
  assert.deepEqual(order(host(2000)), ['0', 'table']);
  assert.equal(Math.round(host(1200)[0].height * 75), 1200);
  assert.equal(
    measureWholeTableHost(
      paragraph('\ufffc글'),
      [{ table: table(0), tableIndex: 0 }],
      600,
      measure,
      10,
      {},
    ),
    null,
  );
});

test('a table in the line goes above a table that floats lower in the paragraph', () => {
  const entries = (offset) => [
    { tableIndex: 0, entry: { table: table(offset), inline: false } },
    { tableIndex: 1, entry: { table: table(0, 1), inline: true } },
  ];
  const plan = {
    state: 'measured',
    sequence: [{ tableIndex: 0 }, { inlineTableIndices: [1] }],
    inlineFlows: [{ indices: [1], flow: { rows: [row(0, 2371)] } }],
    rowCount: 1,
  };
  const at = (offset) => inlineTablesAboveTable(paragraph('\ufffc\ufffc'), entries(offset), plan);
  assert.equal(at(1700), plan);
  const { sequence, inlineFlows } = at(2346);
  assert.deepEqual(sequence, [{ inlineTableIndices: [1] }, { tableIndex: 0 }]);
  assert.equal(Math.round(inlineFlows[0].flow.rows[0].height * 75), 2346);
});

test('the paragraphs behind it fill the room above a table that floats lower', () => {
  const entries = [{ table: table(5000), inline: false }];
  const lines = [row(0, 1600), { tableIndex: 0 }, row(1, 1600), row(2, 1600), row(3, 1600)];
  const flows = (turned) =>
    [1, 2, 3].map((number) => ({ paragraph: number, page_break: number === turned }));
  assert.deepEqual(order(withLinesAboveTables(lines, entries, flows())), [
    '0',
    '1',
    '2',
    'table',
    '3',
  ]);
  assert.deepEqual(order(withLinesAboveTables(lines, entries, flows(2))), [
    '0',
    '1',
    'table',
    '2',
    '3',
  ]);
  // The empty line of the paragraph itself makes no such room.
  assert.deepEqual(order(withLinesAboveTables(lines.slice(1), entries, flows())), [
    'table',
    '1',
    '2',
    '3',
  ]);
});

test('a following inline table can share the room above a lower floating table with the host line', () => {
  const order = [{ inlineTableIndices: [0] }, { tableIndex: 1 }, { tableIndex: 2 }];
  const inline = (number, node, height, ink, anchorHeight, unit = 0) => ({
    inline: true,
    splitMode: 'whole',
    table: { ...table(0, unit), hostParagraph: number, tableNode: node },
    host: { ...paragraph(unit ? '\ufffc  \ufffc' : '\ufffc   '), paragraph: number },
    inlineFlow: {
      state: 'measured',
      rows: [{ ...row(number, height), pageFitHeight: px(ink) }],
      anchors: [{ tableNode: node, rowIndex: 0, unit, y: 0, height: px(anchorHeight) }],
    },
  });
  const entries = [
    inline(0, 11, 7100, 7000, 7000, 3),
    { inline: false, splitMode: 'whole', table: table(10000) },
    inline(2, 13, 3000, 2500, 2700),
  ];
  const before = structuredClone(entries);
  const result = fitFollowingInlineTable(order, entries, []);
  assert.deepEqual(result.sequence, [order[0], order[2], order[1]]);
  assert.equal(Math.round(result.entries[2].inlineFlow.rows[0].height * 75), 2900);
  assert.deepEqual(entries, before);
  assert.deepEqual(
    order.map((s) => s.tableIndex),
    [undefined, 1, 2],
  );
  const noChange = (source, flows = []) =>
    assert.deepEqual(fitFollowingInlineTable(order, source, flows), {
      sequence: order,
      entries: source,
    });
  for (const key of ['page_break', 'column_break'])
    noChange(entries, [{ section: 0, paragraph: 2, [key]: true }]);
  for (const change of [
    (e) => (e[1].table = table(9750)),
    (e) => (e[2].inlineFlow.rows[0].pageFitHeight = px(2950)),
    (e) => (e[2].host.text += '\uac00'),
    (e) => e[2].inlineFlow.rows.push(row(2, 1000)),
    (e) => (e[2].table.parentTableNode = 11),
    (e) => (e[2].host.paragraphShape.breakSettings = { page_break_before: true }),
    (e) => (e[0].table.hostParagraph = 4),
  ]) {
    const source = structuredClone(entries);
    change(source);
    noChange(source);
  }
});

test('a CELL table with its own HWPX marker leaves a line before the next paragraph above it', () => {
  const entry = { table: table(5000), host: paragraph('\ufffc'), inline: false };
  entry.table.sourceGeometry.hold_anchor = false;
  const first = { ...row(1, 1600), startUnit: 0 };
  const last = { ...row(1, 1600), startUnit: 1, lastLine: true };
  const band = { tableIndex: 0 };
  const lines = [band, first, last, row(2, 1600)];
  const arrange = (rows = lines, flows = [], item = entry) =>
    withLinesAboveTables(rows, [item], flows, measure);
  const result = arrange();
  assert.deepEqual(order(result), ['0', '1', '1', 'table', '2']);
  assert.equal(result[0].kind, 'gap');
  assert.equal(Math.round(result[0].height * 75), 1600);
  assert.deepEqual(result.slice(1), [first, last, band, lines[3]]);
  assert.deepEqual(order(lines), ['table', '1', '1', '2']);
  for (const key of ['column_break', 'page_break'])
    assert.deepEqual(arrange(lines, [{ paragraph: 1, [key]: true }]), lines);
  for (const change of [{ text: '\ufffc' }, { sourceObjectAnchor: {} }, { lastLine: false }]) {
    const blocked = [band, first, { ...last, ...change }];
    assert.deepEqual(arrange(blocked), blocked);
  }
  const source = entry.table.sourceGeometry;
  for (const change of [{ hold_anchor: true }, { allow_overlap: true }, { flow_with_text: false }])
    assert.deepEqual(
      arrange(lines, [], {
        ...entry,
        table: { ...entry.table, sourceGeometry: { ...source, ...change } },
      }),
      lines,
    );
  const hwp = structuredClone(entry);
  hwp.host.paragraphShape.spacingFormat = 'hwp5';
  hwp.table.sourceGeometry.hold_anchor = null;
  hwp.table.layoutSource = { prevent_page_break: 0 };
  const hwpResult = arrange(lines, [], hwp);
  assert.equal(Math.round(hwpResult[0].height * 75), 1600);
  assert.deepEqual(hwpResult, [{ ...result[0], height: hwpResult[0].height }, ...result.slice(1)]);
  for (const value of [1, 2, -1, undefined]) {
    hwp.table.layoutSource.prevent_page_break = value;
    assert.deepEqual(arrange(lines, [], hwp), lines);
  }
  source.geometry.vertical_offset = 4199;
  assert.deepEqual(arrange(), lines);
});

test('a trailing table mark may wait while the remaining lines stay above the page break', () => {
  const host = paragraph('가나다라마바사아자차카타파하\ufffc');
  const place = (overlap, pageBreak = 'none') => {
    const t = table(1200, host.text.length - 1);
    t.pagination.page_break = pageBreak;
    t.sourceGeometry.allow_overlap = overlap;
    return measureWholeTableHost(host, [{ table: t, tableIndex: 0 }], 50, measure, 20, {});
  };
  const flow = place(true);
  assert.equal(flow.state, 'measured');
  assert.equal(flow.sequence[1].tableIndex, 0);
  assert.deepEqual(flow.sequence.at(-1).floatingTableUnits, [host.text.length - 1]);
  assert.equal(flow.deferral.line, null);
  assert.equal(Math.round(flow.deferral.restoreSpacing * 75), 400);
  assert.equal(place(false).deferral, undefined);
  assert.equal(place(true, 'cell').deferral, undefined);
});
