import test from 'node:test';
import { followWrappedTable } from '../../web/preview/overlay-table-companion.mjs';
import assert from 'node:assert/strict';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { layoutTableBodyContent } from '../../web/preview/table-body-content-layout.mjs';
import { readFileSync } from 'node:fs';
import { workerCanvasHarness } from '../canvas/worker-harness.mjs';
import {
  tableTextPaintOrder,
  topTablePaintRowIndex,
} from '../../web/preview/table-text-paint-order.mjs';
import { rowAtPoint } from '../../web/preview/row-geometry.mjs';
import { alignCellFragmentFlow } from '../../web/preview/cell-fragment-alignment.mjs';
import { tableCellRowInk } from '../../web/preview/table-cell-band.mjs';
import { measureNestedTable } from '../../web/preview/nested-table-measurement.mjs';
import { bodyTableUsesWholeLines } from '../../web/preview/table-cell-outer-frame.mjs';
import { planCellPageCuts } from '../../web/preview/table-cell-page-cuts.mjs';
import { tableCutSeams } from '../../web/preview/table-cut-seams.mjs';

function fixture() {
  const table = (node, host, list, member, parent, parentList, width) => ({
    section: 0,
    tableNode: node,
    hostParagraph: host,
    anchorUnit: parent === null ? 0 : 1,
    parentTableNode: parent,
    parentListNode: parentList,
    rows: 1,
    columns: 1,
    sourceCaption: null,
    pagination: { page_break: 'none', cell_spacing: 0 },
    sourceGeometry: {
      geometry: {
        width,
        height: 6000,
        width_relative: 4,
        height_relative: 2,
        treat_as_character: parent !== null,
        horizontal_offset: 0,
        vertical_offset: 0,
      },
      text_wrap: 1,
      text_flow: 0,
      flow_with_text: true,
      allow_overlap: false,
      vertical_relative: 2,
      horizontal_relative: 2,
      vertical_alignment: 0,
      horizontal_alignment: 0,
      in_margin: [0, 0, 0, 0],
      out_margin: [0, 0, 0, 0],
    },
    cells: [
      {
        listNode: list,
        row: 0,
        column: 0,
        rowSpan: 1,
        columnSpan: 1,
        width,
        height: 6000,
        paragraphs: [member],
        sourceMargin: { has_margin: false, header: false },
      },
    ],
  });
  return {
    tables: [table(1, 0, 11, 1, null, null, 15000), table(2, 1, 12, 2, 1, 11, 3000)],
    paragraphs: [
      { section: 0, paragraph: 0, text: '\ufffc' },
      { section: 0, paragraph: 1, text: 'A\ufffcB', tableCell: { tableNode: 1, listNode: 11 } },
      { section: 0, paragraph: 2, text: 'child😀', tableCell: { tableNode: 2, listNode: 12 } },
    ],
    paragraphFlows: [0, 1, 2].map((paragraph) => ({
      section: 0,
      paragraph,
      top_level: paragraph === 0,
      host: paragraph === 0 ? 'body' : 'table_cell',
      single_column: true,
      column_declaration: null,
      column_break: false,
      page_break: false,
    })),
    pageSettings: [
      {
        section_ordinal: 0,
        width: 45000,
        height: 60000,
        orientation: 'widely',
        gutter_type: 'left_only',
        duplicate_margins: 0,
        margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
      },
    ],
  };
}

test('inline tables share a baseline only within the same line of a cell', () => {
  for (const [a, b, wrap] of [
    [40, 80, false],
    [80, 40, false],
    [40, 40, false],
    [40, 80, true],
  ]) {
    const content = fixture();
    content.paragraphs[1].text = wrap ? '\ufffc\n\ufffc' : '\ufffc\ufffc';
    const first = content.tables[1];
    first.anchorUnit = 0;
    const other = structuredClone(first);
    other.anchorUnit = wrap ? 2 : 1;
    other.tableNode = 3;
    other.cells[0].listNode = 13;
    other.cells[0].paragraphs = [3];
    for (const [t, h] of [
      [first, a],
      [other, b],
    ]) {
      t.sourceGeometry.geometry.height = t.cells[0].height = h * 75;
    }
    content.tables.push(other);
    content.paragraphs[2].text = '왼쪽';
    content.paragraphs.push({
      ...content.paragraphs[2],
      paragraph: 3,
      text: '오른쪽',
      tableCell: { tableNode: 3, listNode: 13 },
    });
    content.paragraphFlows.push({ ...content.paragraphFlows[2], paragraph: 3 });
    const old = structuredClone(content);
    const layout = layoutTableBodyContent(
      content,
      (s) => ({ width: s.length * 4, height: 10 }),
      100,
    );
    assert.equal(layout.state, 'paginated', layout.error);
    const boxes = [2, 3].map((node) => layout.boxes.find((box) => box.tableNode === node));
    const texts = [2, 3].map((node) => layout.rows.find((r) => r.tableNode === node));
    for (const [i, box] of boxes.entries()) assert.equal(texts[i].y, box.y);
    const [left, right] = boxes;
    if (wrap) {
      assert.ok(right.y >= left.y + a);
      assert.equal(left.x, right.x);
    } else {
      assert.ok(right.x >= left.x + left.width);
      assert.equal(left.y + 0.85 * a, right.y + 0.85 * b);
    }
    assert.deepEqual(content, old);
  }
});

function frontTableFixture() {
  const content = fixture();
  content.pageSettings[0].height = 15000;
  const [table] = content.tables;
  content.tables = [table];
  Object.assign(table.sourceGeometry, {
    text_wrap: 3,
    z_order: 4,
    horizontal_relative: 3,
    affect_line_spacing: false,
    hold_anchor: false,
  });
  table.rows = 3;
  table.sourceGeometry.geometry.height = 18000;
  table.pagination.page_break = 'cell';
  table.cells = [0, 1, 2].map((row) => ({
    ...table.cells[0],
    listNode: 11 + row,
    row,
    paragraphs: [row + 1],
  }));
  content.paragraphs = [
    content.paragraphs[0],
    ...table.cells.map((cell, i) => ({
      section: 0,
      paragraph: i + 1,
      text: 'line' + i,
      tableCell: { tableNode: 1, listNode: cell.listNode },
    })),
    { section: 0, paragraph: 4, text: 'next' },
  ];
  content.paragraphFlows = content.paragraphs.map((p) => ({
    ...content.paragraphFlows[p.tableCell ? 1 : 0],
    paragraph: p.paragraph,
    page_break: p.paragraph === 4,
  }));
  return content;
}

test('a front CELL table keeps its offset on the first page and continues over blank lines', () => {
  const content = frontTableFixture();
  content.tables[0].sourceGeometry.geometry.vertical_offset = 3750;
  content.paragraphFlows.at(-1).page_break = false;
  content.paragraphs.at(-1).text = '';
  for (let i = 5; i < 32; i++) {
    content.paragraphs.push({ section: 0, paragraph: i, text: '' });
    content.paragraphFlows.push({ ...content.paragraphFlows.at(-1), paragraph: i });
  }
  const before = structuredClone(content);
  const layout = () =>
    layoutPageContent(content, (text) => ({ width: text.length * 4, height: 12 }), 140);
  const result = layout();
  assert.equal(result.state, 'paginated', result.error);
  const rows = result.rows.filter((row) => row.tableNode === 1);
  assert.deepEqual(
    rows.map((row) => row.text),
    ['line0', 'line1', 'line2'],
  );
  assert.equal(rows.at(-1).pageOrdinal, 1);
  assert.equal(result.tableAnchors.length, 1);
  assert.equal(result.boxes[0].y, result.pages[0].page.y + 50);
  for (const item of [...result.boxes, ...rows]) {
    assert.equal(item.tablePaintLayer, 'front');
    assert.equal(item.tablePaintZOrder, 4);
    assert.equal(item.positionOwnerTableNode, 1);
    const box = result.pages[item.pageOrdinal].page;
    assert(item.y >= box.y - 1e-8 && item.y + item.height <= box.y + box.height + 1e-8);
  }
  assert.deepEqual(content, before);
  content.paragraphs[0].text = '\ufffc ';
  assert.equal(layout().rows.find((row) => row.text === 'line2').pageOrdinal, 1);
  content.tables[0].pagination.repeat_header = true;
  content.tables[0].cells[0].sourceMargin = { has_margin: false, header: true };
  const repeated = layout();
  assert.deepEqual(
    repeated.repeatedTableHeaderRows?.map((row) => row.text),
    ['line0'],
  );
  assert.equal(repeated.rows.filter((row) => row.text === 'line0').length, 1);
  for (const item of [...repeated.repeatedTableHeaderRows, ...repeated.repeatedTableHeaderBoxes]) {
    assert.equal(item.pageOrdinal, 1);
    assert.equal(item.tablePaintLayer, 'front');
  }
  content.tables[0].pagination.repeat_header = false;
  content.paragraphs[0].text = '\ufffc next';
  assert.equal(layout().rows.find((row) => row.text === 'line2').pageOrdinal, 0);
  content.paragraphs[0].text = '\ufffc';
  content.tables[0].sourceGeometry.hold_anchor = true;
  const held = layout();
  assert.equal(held.rows.find((row) => row.text === 'line2').pageOrdinal, 0);
  const body = (layout) => layout.rows.filter((row) => row.tableNode == null);
  assert.deepEqual(body(result), body(held));
  assert.deepEqual(result.pages, held.pages);
  content.tables[0].sourceGeometry.hold_anchor = false;
  content.tables[0].sourceGeometry.text_wrap = 2;
  assert.equal(layout().rows.find((row) => row.text === 'line2').pageOrdinal, 0);
});

test('a front table continues on paper before the next forced page, retaining its layer', () => {
  const content = frontTableFixture();
  const before = structuredClone(content);
  const layout = () =>
    layoutPageContent(content, (text) => ({ width: text.length * 4, height: 12 }), 100);
  const result = layout();
  assert.equal(result.state, 'paginated', result.error);
  assert.equal(result.pages.length, 3);
  const rows = result.rows.filter((row) => row.tableNode === 1);
  assert.deepEqual(
    rows.map((row) => [row.pageOrdinal, row.text]),
    [
      [0, 'line0'],
      [0, 'line1'],
      [1, 'line2'],
    ],
  );
  assert.deepEqual(
    result.boxes.map((box) => box.pageOrdinal),
    [0, 0, 1],
  );
  for (const item of [...rows, ...result.boxes]) {
    const paper = result.pages[item.pageOrdinal].paper;
    assert(item.y + item.height <= paper.y + paper.height);
    assert.equal(item.tablePaintLayer, 'front');
    assert.equal(item.tablePaintZOrder, 4);
    assert.equal(item.positionOwnerTableNode, 1);
  }
  assert.equal(result.rows.find((row) => row.text === 'next').pageOrdinal, 2);
  assert.equal(result.tableAnchors.length, 1);
  assert.deepEqual(content, before);
  content.paragraphFlows.at(-1).page_break = false;
  assert.equal(layout().rows.find((row) => row.text === 'next').pageOrdinal, 0);
  content.paragraphFlows.at(-1).page_break = true;
  content.tables[0].pagination.page_break = 'none';
  assert.equal(layout().pages.length, 2);
  content.tables[0].pagination.page_break = 'cell';
  content.tables[0].sourceGeometry.flow_with_text = false;
  assert.equal(layout().pages.length, 2);
});

test('nested inline child is measured inside its parent and projected exactly once', () => {
  const content = fixture(),
    before = structuredClone(content);
  const result = layoutTableBodyContent(
    content,
    (text) => ({ width: text.length * 4, height: 12 }),
    20000,
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.deepEqual(result.boxes.map((box) => box.tableNode).sort(), [1, 2]);
  const childRows = result.rows.filter((row) => row.kind === 'text' && row.paragraph === 2);
  assert.equal(childRows.map((row) => row.text).join(''), 'child😀');
  assert(childRows.every((row) => row.tableNode === 2 && row.listNode === 12));
  assert.deepEqual(content, before);
  const invalid = fixture();
  invalid.tables[1].parentListNode = 999;
  let calls = 0;
  assert.equal(
    layoutTableBodyContent(
      invalid,
      () => {
        calls++;
        return 4;
      },
      20000,
    ).error,
    'InvalidNestedTableFlow',
  );
  assert.equal(calls, 0);
});

test('oversized child stays visible and follows root placement within paper', () => {
  const content = fixture();
  content.tables[1].sourceGeometry.geometry.width = 18000;
  content.tables[1].cells[0].width = 18000;
  const measure = (text) => ({ width: text.length * 4, height: 12 });
  const result = layoutTableBodyContent(content, measure, 20000);
  assert.equal(result.state, 'paginated', result.error);
  const child = result.boxes.find((box) => box.tableNode === 2);
  const parent = result.boxes.find((box) => box.tableNode === 1);
  assert.equal(child.width, 240);
  assert(child.x + child.width > parent.x + parent.width);
  assert.equal(child.pageClip, undefined);
  const shifted = structuredClone(content);
  shifted.tables[0].sourceGeometry.geometry.horizontal_offset = 750;
  const moved = layoutTableBodyContent(shifted, measure, 20000);
  assert.equal(moved.state, 'paginated', moved.error);
  assert.equal(moved.boxes.find((box) => box.tableNode === 1).x - parent.x, 10);
  assert.equal(moved.boxes.find((box) => box.tableNode === 2).x - child.x, 10);
  const outside = structuredClone(content);
  outside.tables[1].sourceGeometry.geometry.width = 90000;
  outside.tables[1].cells[0].width = 90000;
  assert.equal(layoutTableBodyContent(outside, measure, 20000).error, 'NestedTablePaperOverflow');
});

test('behind floating child is produced and projected without consuming a text-width unit', () => {
  const content = fixture();
  const child = content.tables[1];
  child.sourceGeometry.geometry.treat_as_character = false;
  child.sourceGeometry.text_wrap = 2;
  child.sourceGeometry.affect_line_spacing = false;
  const before = structuredClone(content);
  const result = layoutTableBodyContent(
    content,
    (text) => ({ width: text.length * 4, height: 12 }),
    20000,
  );
  assert.equal(result.state, 'paginated', result.error);
  assert.deepEqual(result.boxes.map((box) => box.tableNode).sort(), [1, 2]);
  const childRows = result.rows.filter((row) => row.tableNode === 2);
  assert.equal(childRows.map((row) => row.text).join(''), 'child😀');
  assert(childRows.every((row) => row.tablePaintLayer === 'behind'));
  const host = result.rows.find((row) => row.paragraph === 1);
  assert.equal(host.text, 'A\ufffcB');
  assert.deepEqual(host.inlineTables, [{ tableNode: 2, unit: 1 }]);
  assert.equal(
    host.boundaries.find((point) => point.unit === 1).x,
    host.boundaries.find((point) => point.unit === 2).x,
  );
  const order = tableTextPaintOrder(result.rows);
  assert(
    order.indexOf(result.rows.indexOf(childRows[0])) < order.indexOf(result.rows.indexOf(host)),
  );
  assert.deepEqual(content, before);
  const front = structuredClone(content);
  front.tables[1].sourceGeometry.text_wrap = 3;
  const frontResult = layoutTableBodyContent(
    front,
    (text) => ({ width: text.length * 4, height: 12 }),
    20000,
  );
  assert.equal(frontResult.state, 'paginated', frontResult.error);
  assert(
    frontResult.rows
      .filter((row) => row.tableNode === 2)
      .every((row) => row.tablePaintLayer === 'front'),
  );
  const invalid = structuredClone(content);
  invalid.tables[1].sourceGeometry.affect_line_spacing = true;
  assert.equal(
    layoutTableBodyContent(invalid, (text) => ({ width: text.length * 4, height: 12 }), 20000)
      .error,
    'UnsupportedNestedTableAnchor',
  );
});

test('table paint order keeps geometry intact and groups behind body front', () => {
  const rows = [{ tablePaintLayer: 'front' }, {}, { tablePaintLayer: 'behind' }, {}];
  const before = structuredClone(rows);
  assert.deepEqual(tableTextPaintOrder(rows), [2, 1, 3, 0]);
  assert.deepEqual(rows, before);
  assert.equal(
    topTablePaintRowIndex(rows, () => true),
    0,
  );
  assert.throws(
    () => tableTextPaintOrder([{ tablePaintLayer: 'unknown' }]),
    /InvalidTablePaintLayer/,
  );
});

test('inline and behind or front nested siblings share current paragraph anchors', () => {
  for (const wrap of [2, 3]) {
    const content = fixture();
    const overlay = structuredClone(content.tables[1]);
    Object.assign(overlay, { tableNode: 3, anchorUnit: 3 });
    overlay.cells[0].listNode = 13;
    overlay.cells[0].paragraphs = [3];
    overlay.sourceGeometry.geometry.treat_as_character = false;
    overlay.sourceGeometry.text_wrap = wrap;
    overlay.sourceGeometry.affect_line_spacing = false;
    content.tables.push(overlay);
    content.paragraphs[1].text = 'A\ufffcB\ufffcC';
    content.paragraphs.push({
      section: 0,
      paragraph: 3,
      text: 'overlay😀',
      tableCell: { tableNode: 3, listNode: 13 },
    });
    content.paragraphFlows.push({ ...content.paragraphFlows[2], paragraph: 3 });
    const before = structuredClone(content);
    const result = layoutTableBodyContent(
      content,
      (text) => ({ width: text.length * 4, height: 12 }),
      20000,
    );
    assert.equal(result.state, 'paginated', result.error);
    assert.deepEqual(result.boxes.map((box) => box.tableNode).sort(), [1, 2, 3]);
    const host = result.rows.find((row) => row.kind === 'text' && row.paragraph === 1);
    assert.equal(host.text, 'A\ufffcB\ufffcC');
    assert.equal(
      host.boundaries.find((b) => b.unit === 3).x,
      host.boundaries.find((b) => b.unit === 4).x,
    );
    assert(
      host.boundaries.find((b) => b.unit === 2).x > host.boundaries.find((b) => b.unit === 1).x,
    );
    const overlayRows = result.rows.filter((row) => row.tableNode === 3);
    assert.equal(overlayRows.map((row) => row.text).join(''), 'overlay😀');
    assert(overlayRows.every((row) => row.tablePaintLayer === (wrap === 2 ? 'behind' : 'front')));
    assert.deepEqual(content, before);
    const reverse = structuredClone(content);
    reverse.tables.reverse();
    const reversed = layoutTableBodyContent(
      reverse,
      (text) => ({ width: text.length * 4, height: 12 }),
      20000,
    );
    assert.equal(reversed.state, 'paginated', reversed.error);
    assert.deepEqual(
      reversed.boxes.map((box) => [box.tableNode, box.x, box.y]).sort(),
      result.boxes.map((box) => [box.tableNode, box.x, box.y]).sort(),
    );
  }
});

test('renderer paints floating child text behind its host without painting its placeholder', async (t) => {
  const h = await workerCanvasHarness(t, { paintFrames: true });
  const content = fixture();
  content.tables[1].sourceGeometry.geometry.treat_as_character = false;
  content.tables[1].sourceGeometry.text_wrap = 2;
  content.tables[1].sourceGeometry.affect_line_spacing = false;
  const calls = [];
  h.canvas.getContext('2d').fillText = (text) => calls.push(text);
  h.renderer.show({ ...content, format: 'hwpx', limited: false });
  h.paint();
  assert.equal(h.renderer.layout().pageLayoutError, undefined);
  assert(calls.includes('c'));
  assert(calls.includes('A'));
  assert(calls.indexOf('c') < calls.indexOf('A'));
  assert(!calls.includes('◇'));
  const layout = h.renderer.layout();
  const host = layout.rows.find((row) => row.kind === 'text' && row.paragraph === 1);
  const point = rowAtPoint(
    layout,
    (host.x ?? 20) + (host.paragraphX ?? 0) + 2,
    host.y + (host.textTop ?? 8) + 2,
  );
  assert.equal(
    layout.rows[point].paragraph,
    1,
    'foreground host text wins over overlapping behind text',
  );
  t.diagnostic(
    'Synthetic content with actual renderer and simulated Canvas; no browser pixel or Hangul fidelity proof',
  );
});

test('actual nested inline fixture reports child width overflow instead of omitting children', async (t) => {
  assert(process.env.HWPJS_TEST_WASM, 'explicit field display candidate required');
  const h = await workerCanvasHarness(t);
  const loaded = await h.send({
    kind: 'load',
    format: 'hwpx',
    bytes: readFileSync('legacy/rust/crates/hwp-core/tests/fixtures/table-bug.hwpx'),
  });
  assert.equal(loaded.error, undefined);
  const before = structuredClone(loaded.content);
  assert.equal(loaded.content.tables.filter((row) => row.parentTableNode != null).length, 5);
  const measure = (text) => ({ width: text.length * 4, height: 10 });
  const root = loaded.content.tables.find((table) => table.tableNode === 2282);
  const result = measureNestedTable(loaded.content, root, measure);
  assert.equal(result.error, 'InlineObjectLineWidthOverflow');
  assert.equal(result.tableNode, 2282);
  assert(Number.isFinite(result.availableWidth));
  assert(result.objects.some((object) => object.width > result.availableWidth));
  assert.equal(layoutTableBodyContent(loaded.content, measure, 20000).error, 'UnsupportedPageFlow');
  assert.deepEqual(loaded.content, before);
});

test('a label behind a wrapped table follows the same paragraph onto the next sheet', () => {
  const t = frontTableFixture().tables[0];
  const source = t.sourceGeometry;
  Object.assign(source, { allow_overlap: true, text_wrap: 2, horizontal_relative: 2 });
  source.geometry.vertical_offset = 7500;
  t.rows = 1;
  t.cells = t.cells.slice(0, 1);
  t.cells[0].height = 1200;
  source.geometry.height = 1200;
  t.pagination.page_break = 'none';
  const sibling = structuredClone(t);
  sibling.tableNode = 2;
  sibling.anchorUnit = 2;
  sibling.sourceGeometry.text_wrap = 0;
  sibling.sourceGeometry.geometry.vertical_offset = 750;
  const host = {
    section: 0,
    paragraph: 0,
    text: '\ufffc\ufffc',
    startUnit: 0,
    endUnit: 2,
    height: 0,
    pageOrdinal: 0,
  };
  const paper = { x: 20, y: 340, width: 600, height: 300 };
  const page = { x: 20, y: 370, width: 600, height: 240 };
  const boxes = { paper, page, column: page };
  const base = {
    pages: [{ ordinal: 1, section: 0, paper, page, columns: [page] }],
    tableAnchors: [{ section: 0, tableNode: 2, hostParagraph: 0, anchorUnit: 2 }],
    boxes: [
      {
        section: 0,
        tableNode: 2,
        pageOrdinal: 1,
        x: 20,
        y: 380,
        width: 300,
        height: 160,
        referenceBoxes: boxes,
      },
    ],
  };
  const original = {
    rectangle: { x: 20, y: 330, width: 200, height: 16 },
    tablePaintLayer: 'behind',
  };
  const ref = {
    pageOrdinal: 0,
    referenceBoxes: { paper: { ...paper, y: 20 }, paragraph: { height: 0 } },
  };
  const all = [t, sibling];
  const before = structuredClone([all, base, ref, host, original]);
  const repeat = (refs, opts) => ({
    state: 'placed',
    rectangle: { x: 20, y: refs.paragraph.y + 100, width: 200, height: 16 },
    ...opts,
  });
  const follow = () => followWrappedTable(t, all, base, host, ref, original, repeat);
  const moved = follow();
  assert.equal(moved.pageOrdinal, 1);
  assert.equal(moved.rectangle.y, 470);
  assert.deepEqual([all, base, ref, host, original], before);
  host.text = '\ufffcA';
  assert.equal(follow(), original);
  host.text = '\ufffc\ufffc';
  original.rectangle.y = 100;
  assert.equal(follow(), original);
  original.rectangle.y = 330;
  base.boxes[0].height = 50;
  assert.equal(follow(), original);
  base.boxes[0].height = 160;
  sibling.hostParagraph = 3;
  assert.equal(follow(), original);
  sibling.hostParagraph = 0;
  source.allow_overlap = false;
  assert.equal(follow(), original);
});

test('본문을 감싼 자동 높이 단일 열 표와 높이가 지정된 표를 구별한다', () => {
  const content = fixture();
  const table = content.tables[0];
  const g = table.sourceGeometry;
  Object.assign(g, {
    in_margin: [0, 0, 100, 200],
    text_wrap: 1,
    flow_with_text: true,
    vertical_relative: 2,
  });
  Object.assign(table.pagination, { page_break: 'cell', no_adjust: false });
  table.rows = 2;
  table.cells[0].height = 300;
  table.cells.push({ ...table.cells[0], row: 1, listNode: 13, paragraphs: [3] });
  const entry = {
    table,
    host: content.paragraphs[0],
    measured: { flows: new Map([[13, { boxes: [{}] }]]) },
  };
  assert.equal(bodyTableUsesWholeLines(entry), true);
  for (const edit of [
    (e) => e.table.cells[0].height++,
    (e) => (e.table.cells[0].sourceMargin.header = true),
    (e) => (e.table.pagination.no_adjust = true),
    (e) => (e.table.sourceGeometry.geometry.vertical_offset = 100),
    (e) => (e.host.text += '글'),
    (e) => e.measured.flows.clear(),
    (e) => (e.table.columns = 2),
    (e) => (e.table.cells[1].sourceMargin.has_margin = true),
  ]) {
    const copy = structuredClone(entry);
    edit(copy);
    assert.equal(bodyTableUsesWholeLines(copy), false);
  }
});

test('이어지는 셀의 마지막 글자는 바깥 여백을 넘지 않고 아래 줄 간격만 여백을 쓴다', () => {
  // In the Viewer the empty paragraph after the heading moves up at 359 HWPUNIT.
  const px = (value) => value / 75;
  const table = { rows: 1, cells: [{ row: 0, rowSpan: 1, listNode: 1 }] };
  const height = px(90000);
  const measured = {
    flows: new Map([[1, { height }]]),
    grid: { rows: [height], cells: [{ y: 0 }] },
  };
  const seams = tableCutSeams(table, measured, 0, px(141), {
    top: 0,
    bottom: 0,
    lineMargins: px(2 * 283),
  });
  for (const delta of [0, 350, 358, 359, 360, 370]) {
    const start = px(141 + 73896 - delta);
    const end = start + px(1390);
    const plan = planCellPageCuts(
      height,
      [
        { start, inkEnd: start + px(1200), end },
        { start: end, inkEnd: end + px(1200), end: end + px(1920) },
      ],
      px(75686),
      { seams },
    );
    assert.equal(plan.state, 'planned', plan.error);
    assert.equal(plan.fragments[0].end, delta < 359 ? start : end);
    assert.equal(plan.fragments[1].start, plan.fragments[0].end);
  }
});

function checkWholeLineFragments({ spaced, bottom, cases }) {
  const content = fixture();
  const [table] = content.tables;
  Object.assign(table.sourceGeometry, {
    in_margin: [0, 0, 150, 150],
    out_margin: [0, 0, 450, bottom],
  });
  Object.assign(table.pagination, { page_break: 'cell', no_adjust: false });
  table.rows = 2;
  const [body] = table.cells;
  body.height = 300;
  body.row = 1;
  table.cells.unshift({ ...body, row: 0, listNode: 13, paragraphs: [3] });
  for (let paragraph = 3; paragraph < 14; paragraph++) {
    const title = paragraph === 3;
    if (!title) body.paragraphs.push(paragraph);
    content.paragraphs.push({
      section: 0,
      paragraph,
      text: title ? '제목' : '글 ' + paragraph,
      ...(spaced &&
        paragraph <= 5 && {
          paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 160 },
        }),
      tableCell: { tableNode: 1, listNode: title ? 13 : 11 },
    });
    content.paragraphFlows.push({ ...content.paragraphFlows[1], paragraph });
  }
  for (const [height, firstCount, offset, pages = 2] of cases) {
    content.pageSettings[0].height = height * 75;
    const before = structuredClone(content);
    const layout = layoutPageContent(content, (s) => ({ width: s.length * 4, height: 12 }), 20000);
    assert.equal(layout.pageLayoutError, undefined);
    assert.equal(layout.pages.length, pages, 'height=' + height);
    const rows = layout.rows.filter((r) => r.paragraph >= 4);
    assert.deepEqual(
      rows.map((r) => r.paragraph),
      Array.from({ length: 10 }, (_, i) => i + 4),
    );
    assert.equal(rows.filter((r) => r.pageOrdinal === 0).length, firstCount, 'height=' + height);
    for (const box of layout.boxes) {
      const col = box.referenceBoxes.column;
      assert.ok(box.y >= col.y && box.y + box.height <= col.y + col.height + 1e-6);
    }
    const title = layout.boxes.find((box) => box.listNode === 13);
    const top = title.y - title.referenceBoxes.column.y;
    assert.ok(Math.abs(top - offset) < 1e-6);
    assert.deepEqual(content, before);
  }
}

test('본문을 감싼 표는 아랫부분 셀 여백까지 단 안에 두고 남은 만큼 위 여백을 보인다', () => {
  checkWholeLineFragments({
    spaced: true,
    bottom: 0,
    cases: [
      [120, 1, 0.8],
      [125, 1, 5.8],
      [130, 1, 6],
      [140, 2, 1.6],
      [145, 2, 6],
    ],
  });
});

test('글줄 아래 공간이 없으면 위아래 여백을 뺀 높이에 맞춰 글줄 전체를 보낸다', () => {
  checkWholeLineFragments({
    spaced: false,
    bottom: 450,
    cases: [
      [120, 0, 6, 3],
      [125, 0, 6],
      [130, 1, 6],
      [140, 2, 6],
    ],
  });
});

test('셀 안의 글자처럼 놓인 표는 줄 간격에 영향을 주는 경우에만 다음 문단을 더 민다', () => {
  for (const format of ['hwpx', 'hwp5']) {
    for (const enabled of [false, true]) {
      const content = fixture();
      const [parent, child] = content.tables;
      parent.pagination.page_break = 'cell';
      child.sourceGeometry.affect_line_spacing = enabled;
      const host = content.paragraphs[1];
      host.paragraphShape = { spacingFormat: format, legacySpacingKind: 0, legacySpacing: 160 };
      parent.cells[0].paragraphs.push(3);
      content.paragraphs.push({ ...host, paragraph: 3, text: '다음 문단' });
      content.paragraphFlows.push({ ...content.paragraphFlows[1], paragraph: 3 });
      const before = structuredClone(content);
      const result = measureNestedTable(content, parent, (s) => ({
        width: s.length * 4,
        height: 12,
      }));
      assert.equal(result.state, 'measured', result.error);
      const flow = result.flows.get(11);
      const first = flow.rows.find((r) => r.paragraph === 1);
      const next = flow.rows.find((r) => r.paragraph === 3);
      assert.equal(first.textHeight, 12);
      assert.equal(flow.boxes[0].height, 80);
      assert.equal(first.height, enabled ? 128 : 87.2);
      assert.equal(next.y - first.y, first.height);
      assert.deepEqual(content, before);
    }
  }
});

test('셀 안에서 나누지 않는 표의 높이와 바깥 여백은 줄 아래의 빈 공간이 아니다', () => {
  for (const mode of ['none', 'cell', 'table']) {
    const content = fixture();
    const [parent, child] = content.tables;
    parent.pagination.page_break = 'cell';
    child.pagination.page_break = mode;
    child.sourceGeometry.out_margin = [0, 0, 150, 300];
    const before = structuredClone(content);
    const result = measureNestedTable(content, parent, (s) => ({
      width: s.length * 4,
      height: 12,
    }));
    assert.equal(result.state, 'measured', result.error);
    const flow = result.flows.get(11);
    const row = flow.rows.find((item) => item.paragraph === 1);
    assert.equal(row.textHeight, 12);
    assert.equal(flow.boxes[0].height, 80);
    assert.equal(tableCellRowInk(row), mode === 'none' ? 86 : 12);
    assert.deepEqual(content, before);
  }
});

test('중첩 표 옆의 번호는 연속된 셀이나 첫 쪽 조각의 가운데에 한 번만 놓인다', () => {
  const content = fixture();
  const [parent] = content.tables;
  parent.columns = 2;
  parent.pagination.page_break = 'cell';
  parent.cells[0].width = 9000;
  parent.cells.push({
    ...parent.cells[0],
    listNode: 13,
    column: 1,
    paragraphs: [3],
    width: 6000,
    sourceVerticalAlignment: 1,
  });
  content.paragraphs.push({
    section: 0,
    paragraph: 3,
    text: '7',
    tableCell: { tableNode: 1, listNode: 13 },
  });
  content.paragraphFlows.push({ ...content.paragraphFlows[1], paragraph: 3 });
  const before = structuredClone(content);
  const measure = (s) => ({ width: s.length * 4, height: 12 });
  const result = measureNestedTable(content, parent, measure, { deferMultilineAlignment: true });
  assert.equal(result.state, 'measured', result.error);
  const flow = result.flows.get(13);
  assert.equal(flow.rows[0].y, 0);
  const first = alignCellFragmentFlow(flow, 0, 0, 52, { top: 0, bottom: 0 });
  assert.equal(first.rows[0].y, (52 - 12) / 2);
  const whole = layoutTableBodyContent(content, measure, 20000);
  assert.equal(whole.state, 'paginated', whole.error);
  const box = whole.boxes.find((b) => b.listNode === 13);
  assert.equal(box.height, 80);
  const labels = whole.rows.filter((r) => r.paragraph === 3);
  assert.deepEqual(
    labels.map((r) => r.y - box.y),
    [(80 - 12) / 2],
  );
  assert.deepEqual(content, before);
});
