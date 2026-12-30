import { fitEmptyTableTail } from '../../web/preview/empty-table-tail.mjs';
import { markEmptyFootFrames } from '../../web/preview/empty-foot-frame.mjs';
import { hwp5TableBorderPaintPlan } from '../../web/preview/hwp5-table-border-plan.mjs';
import { tableLineOrigins } from '../../web/preview/table-border-stroke.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tableBorderPaintPlan,
  tableBorderPaintIndex,
  tableBorderPlanForBox,
} from '../../web/preview/table-border-plan.mjs';
import { paintTableBorder } from '../../web/preview/table-border-paint.mjs';
const source = () => ({
  unknown_children: 0,
  unknown_attributes: 0,
  fill_node: null,
  three_d: '0',
  shadow: 'false',
  center_line: 'NONE',
  slash: 'NONE',
  back_slash: 'NONE',
  slash_crooked: '0',
  slash_is_counter: '0',
  back_slash_crooked: '0',
  back_slash_is_counter: '0',
  diagonal: { style: 'SOLID' },
  edges: Array.from({ length: 4 }, () => ({ style: 'NONE', width: '0.12 mm', color: '#000000' })),
});
function solidStyle() {
  return {
    ...source(),
    node: 4,
    fill_node: 8,
    fill_report: {
      brushes: [
        {
          part_kind: 'header',
          section_ordinal: null,
          element_index: 8,
          parent_element_index: 4,
          direct_children: 1,
          other_attributes: 0,
        },
      ],
      nodes: [
        {
          brush_index: 0,
          kind: 'win_brush',
          direct_children: 0,
          other_attributes: 0,
          unknown_enums: 0,
          non_six_hex_colors: 0,
          raw: ['#123456', null, null, '0'],
        },
      ],
    },
  };
}
test('table solid fill retains exact header owner and paints before strokes', () => {
  const style = solidStyle();
  const before = structuredClone(style),
    plan = tableBorderPaintPlan(style);
  assert.deepEqual(plan, { state: 'none', fill: { state: 'solid', color: '#123456' } });
  const compound = structuredClone(style);
  compound.edges[0] = { style: 'DOUBLE', width: '0.12 mm', color: '#000000' };
  assert.deepEqual(tableBorderPaintPlan(compound), {
    state: 'unavailable',
    error: 'UnsupportedTableBorderPaint',
    fill: { state: 'solid', color: '#123456' },
  });
  for (const patch of [{ shadow: '1' }, { three_d: '1' }]) {
    const decorated = { ...structuredClone(style), ...patch };
    assert.deepEqual(tableBorderPaintPlan(decorated), {
      state: 'unavailable',
      error: 'UnsupportedTableBorderPaint',
      fill: { state: 'solid', color: '#123456' },
    });
  }
  // Unsupported diagonal geometry is a separate diagnostic: verified fill and
  // ordinary edges survive. 3D/shadow effects above still reject the border plan.
  for (const [patch, reason] of [
    // The shape is known, and the file names no pen for it.
    [{ center_line: 'HORIZONTAL' }, 'UnsupportedTableDiagonalStroke'],
    [{ slash: 'SLASH' }, 'UnsupportedTableDiagonalShape'],
    [{ back_slash: 'BACK_SLASH' }, 'UnsupportedTableDiagonalShape'],
  ]) {
    const decorated = { ...structuredClone(style), ...patch };
    decorated.edges[0] = { style: 'SOLID', width: '0.12 mm', color: '#2973a1' };
    assert.deepEqual(tableBorderPaintPlan(decorated), {
      state: 'strokes',
      strokes: [{ edge: 0, width: (0.12 * 96) / 25.4, color: '#2973a1' }],
      fill: { state: 'solid', color: '#123456' },
      diagonalDiagnostic: { state: 'unsupported', reason },
    });
  }
  const calls = [],
    ctx = {
      save() {
        calls.push('save');
      },
      restore() {
        calls.push('restore');
      },
      fillRect(...args) {
        calls.push(args);
      },
    };
  assert.equal(paintTableBorder(ctx, { x: 3, y: 40, width: 90, height: 20 }, plan, 7), true);
  assert.equal(ctx.fillStyle, '#123456');
  assert.deepEqual(calls, ['save', [3, 33, 90, 20], 'restore']);
  for (const mutate of [
    (s) => s.fill_report.brushes[0].parent_element_index++,
    (s) => (s.fill_report.brushes[0].part_kind = 'section'),
    (s) => (s.fill_report.nodes[0].raw[3] = '50'),
    (s) => (s.fill_report.nodes[0].raw[2] = 'HORIZONTAL'),
    (s) => (s.fill_report.nodes[0].brush_index = 1),
  ]) {
    const invalid = structuredClone(style);
    mutate(invalid);
    assert.equal(tableBorderPaintPlan(invalid).state, 'unavailable');
    assert.notEqual(tableBorderPaintPlan({ ...invalid, shadow: '1' }).fill?.state, 'solid');
  }
  for (const patch of [{ unknown_attributes: 1 }, { unknown_children: 1 }])
    assert.equal(tableBorderPaintPlan({ ...style, ...patch }).fill, undefined);
  assert.deepEqual(style, before);
  const throwing = {
    save() {},
    restore() {
      calls.push('restored');
    },
    fillRect() {
      throw Error('fill');
    },
  };
  assert.throws(
    () => paintTableBorder(throwing, { x: 0, y: 0, width: 10, height: 10 }, plan, 0),
    /fill/,
  );
  assert.equal(calls.at(-1), 'restored');
});
test('source table borders keep inactive diagonal defaults and refuse unproven paint', () => {
  assert.deepEqual(tableBorderPaintPlan(source()), { state: 'none' });
  for (const patch of [
    { unknown_attributes: undefined },
    { unknown_attributes: 1 },
    { unknown_children: 1 },
    { fill_node: 9 },
    { shadow: '1' },
    { three_d: null },
  ])
    assert.equal(tableBorderPaintPlan({ ...source(), ...patch }).state, 'unavailable');
  // An unknown diagonal shape must remain visible as a diagnostic even
  // when the independent orthogonal plan correctly contains no strokes.
  assert.deepEqual(tableBorderPaintPlan({ ...source(), slash: 'SLASH' }), {
    state: 'none',
    diagonalDiagnostic: { state: 'unsupported', reason: 'UnsupportedTableDiagonalShape' },
  });
  // A center line that is not named is none.
  assert.deepEqual(tableBorderPaintPlan({ ...source(), center_line: null }), { state: 'none' });
  for (const edge of [
    { style: 'DOUBLE' },
    { style: 'SOLID', width: '0.1 cm', color: '#000000' },
    { style: 'SOLID', width: '0 mm', color: '#000000' },
    { style: 'SOLID', width: '0.1 mm', color: 'unknown' },
  ]) {
    const value = source();
    value.edges[0] = edge;
    assert.equal(tableBorderPaintPlan(value).state, 'unavailable');
  }
  const content = {
    tableBorderSources: [
      {
        sourceOnly: true,
        section: 0,
        cells: [{ table_node: 1, list_node: 4, style_index: 0 }],
        styles: [source()],
      },
    ],
  };
  assert.equal(
    tableBorderPlanForBox(tableBorderPaintIndex(content), { section: 0, tableNode: 1, listNode: 4 })
      .state,
    'none',
  );
  assert.equal(
    tableBorderPlanForBox(tableBorderPaintIndex(content), { section: 1, tableNode: 1, listNode: 4 })
      .state,
    'unavailable',
  );
  assert.equal(tableBorderPlanForBox(tableBorderPaintIndex({}), {}).state, 'proxy');
});
test('solid table border paint uses millimeters source colors one scroll and balanced state', () => {
  const value = source();
  value.edges[0] = { style: 'SOLID', width: '0.12 mm', color: '#123456' };
  const plan = tableBorderPaintPlan(value),
    calls = [],
    box = { x: 10, y: 30, width: 100, height: 40 };
  assert.equal(plan.state, 'strokes');
  assert.equal(plan.strokes[0].width, (0.12 * 96) / 25.4);
  const ctx = new Proxy(
    {},
    {
      set(target, key, value) {
        target[key] = value;
        calls.push([key, value]);
        return true;
      },
      get(target, key) {
        return target[key] ?? ((...args) => calls.push([key, ...args]));
      },
    },
  );
  assert.equal(paintTableBorder(ctx, box, plan, 5), true);
  assert(calls.some((c) => c[0] === 'moveTo' && c[1] === 10 && c[2] === 25));
  assert(calls.some((c) => c[0] === 'lineTo' && c[1] === 10 && c[2] === 65));
  assert.equal(calls.filter((c) => c[0] === 'stroke').length, 1);
  assert.equal(calls[0][0], 'save');
  assert.equal(calls.at(-1)[0], 'restore');
  calls.length = 0;
  assert.equal(paintTableBorder(ctx, box, { state: 'none' }, 5), true);
  assert.equal(calls.length, 0);
  const throwing = {
    save() {},
    restore() {
      calls.push(['restored']);
    },
    setLineDash() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    stroke() {
      throw new Error('paint');
    },
  };
  assert.throws(() => paintTableBorder(throwing, box, plan, 5), /paint/);
  assert.deepEqual(calls, [['restored']]);
});

const mm = (value) => (value * 96) / 25.4;
/** Every stroke with its ends and pen, rounded to a thousandth of a millimeter. */
function painted(cells) {
  const strokes = [];
  const round = (value) => Math.round((value * 25.4 * 1000) / 96) / 1000;
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    setLineDash(dash) {
      this.dash = dash;
    },
    moveTo(...from) {
      this.from = from;
    },
    lineTo(...to) {
      this.to = to;
    },
    stroke() {
      strokes.push({
        ends: [...this.from, ...this.to].map(round),
        width: round(this.lineWidth),
        dash: this.dash.map(round),
        ...(this.dash.length ? { phase: round(this.lineDashOffset) } : {}),
      });
    },
  };
  const origins = tableLineOrigins(cells.map(({ box }) => box));
  for (const { box, plan } of cells)
    assert.equal(paintTableBorder(ctx, box, plan, 0, { origin: origins.get(box) }), true);
  return strokes;
}
const cell = (listNode, x, y, width, height) => ({
  section: 0,
  tableNode: 10,
  listNode,
  pageOrdinal: 0,
  x: mm(x),
  y: mm(y),
  width: mm(width),
  height: mm(height),
});
const edged = (edges) => {
  const style = source();
  for (const [edge, [line, width, color = '#000000']] of Object.entries(edges))
    style.edges[edge] = { style: line, width: `${width} mm`, color };
  return tableBorderPaintPlan(style);
};

test('cells that share a dashed edge draw one line from the corner of the table', () => {
  const [upper, left, right] = painted([
    { box: cell(11, 5, 5, 40, 10), plan: edged({ 3: ['DOT', 0.12] }) },
    { box: cell(12, 5, 15, 10, 10), plan: edged({ 2: ['DOT', 0.12] }) },
    { box: cell(13, 15, 15, 30, 10), plan: edged({ 2: ['DOT', 0.12] }) },
  ]);
  // 0.17 mm of ink and a gap of 0.26 mm in the HTML that Hancom exports.
  assert.deepEqual(upper, { ends: [5, 15, 45, 15], width: 0.12, dash: [0.17, 0.258], phase: 0 });
  assert.deepEqual(left, { ...upper, ends: [5, 15, 15, 15] });
  assert.deepEqual(right, { ...upper, ends: [15, 15, 45, 15], phase: 10 });
  const [down] = painted([
    { box: cell(11, 5, 5, 40, 10), plan: edged({}) },
    { box: cell(12, 5, 15, 40, 10), plan: edged({ 0: ['DASH', 0.2] }) },
  ]);
  // 4.077 pt and 2.518 pt in Hancom's PDF of an exam sheet.
  assert.deepEqual(down, { ends: [5, 15, 5, 25], width: 0.2, dash: [1.44, 0.88], phase: 10 });
});

test('a border meets the borders at its ends as Hancom draws them', () => {
  const box = cell(11, 0, 0, 30, 10);
  // table-bug.HTML: a 0.12 mm rule between two 0.4 mm sides starts at -0.20.
  assert.deepEqual(
    painted([
      { box, plan: edged({ 0: ['SOLID', 0.4], 1: ['SOLID', 0.4], 2: ['SOLID', 0.12] }) },
    ]).map(({ ends }) => ends),
    [
      [0, 0, 0, 10],
      [30, 0, 30, 10],
      [-0.2, 0, 30.2, 0],
    ],
  );
  // chart.HTML: the outer stroke of a double border goes round the inner one.
  const double = ['DOUBLE_SLIM', 0.5];
  assert.deepEqual(
    painted([{ box, plan: edged({ 0: double, 1: double, 2: double, 3: double }) }]),
    [
      [-0.185, -0.245, -0.185, 10.245],
      [0.185, 0.125, 0.185, 9.875],
      [29.815, 0.125, 29.815, 9.875],
      [30.185, -0.245, 30.185, 10.245],
      [-0.245, -0.185, 30.245, -0.185],
      [0.125, 0.185, 29.875, 0.185],
      [0.125, 9.815, 29.875, 9.815],
      [-0.245, 10.185, 30.245, 10.185],
    ].map((ends) => ({ ends, width: 0.12, dash: [] })),
  );
  // noori.html: alone it goes half a stroke beyond its ends.
  assert.deepEqual(
    painted([{ box, plan: edged({ 2: double }) }]).map(({ ends }) => ends),
    [
      [-0.06, -0.185, 30.06, -0.185],
      [-0.06, 0.185, 30.06, 0.185],
    ],
  );
});

test('every straight line of both formats has a border of its own', () => {
  const lines = [
    'NONE',
    'SOLID',
    'DASH',
    'DOT',
    'DASH_DOT',
    'DASH_DOT_DOT',
    'LONG_DASH',
    'CIRCLE',
    'DOUBLE_SLIM',
    'SLIM_THICK',
    'THICK_SLIM',
    'SLIM_THICK_SLIM',
  ];
  const seen = new Set();
  for (const [kind, line] of lines.entries()) {
    const hwp5 = hwp5TableBorderPaintPlan({
      fill_known: true,
      unknown_fill_bytes: null,
      extra_bytes: 0,
      fill_flags: 0,
      additional_bytes: 0,
      pattern: null,
      gradient: null,
      image: null,
      attributes: 0,
      borders: [0, 0, kind, 0, 0].map((value) => ({ kind: value, width: 9, color: 0x0000ff })),
    });
    const hwpx = edged({ 2: [line, 0.7, '#ff0000'] });
    assert.deepEqual(hwp5, hwpx, line);
    if (!kind) {
      assert.deepEqual(hwpx, { state: 'none' });
      continue;
    }
    const strokes = painted([{ box: cell(11, 0, 0, 30, 10), plan: hwpx }]);
    const total = strokes.reduce((sum, { width }) => sum + width, 0);
    assert(total <= 0.7001 && strokes.every(({ width }) => width > 0.1), line);
    seen.add(JSON.stringify(strokes));
  }
  assert.equal(seen.size, lines.length - 1);
  for (const line of ['WAVE', 'DOUBLEWAVE', 'THICK3D', '3D', 'toString', undefined])
    assert.equal(edged({ 2: [line, 0.7] }).state, 'unavailable');
});

test('HWP5 source-bound cells with no cell, table, or zone style have no authored paint', () => {
  const box = { section: 0, tableNode: 10, listNode: 11 };
  const cell = {
    listNode: 11,
    layoutSource: {
      table_record_node: 10,
      list_node: 11,
      border_fill_id: 0,
    },
  };
  const table = {
    section: 0,
    tableNode: 10,
    cells: [cell],
    layoutSource: {
      table_record_node: 10,
      border_fill_id: 0,
      zone_count: 0,
    },
  };
  const content = { hwp5BorderFillSources: [], tables: [table] };
  const plan = () => tableBorderPlanForBox(tableBorderPaintIndex(content), box);
  assert.deepEqual(plan(), { state: 'none' });
  for (const [record, key, invalid] of [
    [cell.layoutSource, 'border_fill_id', 1],
    [cell.layoutSource, 'list_node', 12],
    [table.layoutSource, 'border_fill_id', 1],
    [table.layoutSource, 'zone_count', 1],
  ]) {
    const original = record[key];
    record[key] = invalid;
    assert.equal(plan().state, 'unavailable');
    record[key] = original;
  }
});

test('table hatch paint uses the print canvas factory without an owner document', () => {
  const calls = [];
  const tile = {
    getContext: () => ({
      fillRect() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
    }),
  };
  const ctx = {
    canvas: {},
    save() {},
    restore() {},
    createPattern(canvas, repeat) {
      assert.equal(canvas, tile);
      assert.equal(repeat, 'repeat');
      return {};
    },
    fillRect(...args) {
      calls.push(args);
    },
  };
  assert.equal(
    paintTableBorder(
      ctx,
      { x: 2, y: 3, width: 20, height: 10 },
      {
        state: 'none',
        fill: { state: 'pattern', background: '#ffffff', color: '#000000', kind: 'CROSS' },
      },
      1,
      { createCanvas: () => tile },
    ),
    true,
  );
  assert.deepEqual(calls, [[2, 2, 20, 10]]);
});

test('opaque TOTAL JPEG may cover a supported solid or linear cell base', () => {
  const node = (kind, parent_node_index, direct_children, attributes) => ({
    kind,
    parent_node_index,
    direct_children,
    brush_index: 0,
    other_attributes: 0,
    unknown_enums: 0,
    non_six_hex_colors: 0,
    raw: Object.assign(Array(19).fill(null), attributes),
  });
  const bases = [
    [node('win_brush', null, 0, { 0: '#FF7F3F', 3: '0' })],
    [
      node('gradation', null, 2, {
        4: 'LINEAR',
        5: '90',
        6: '0',
        7: '0',
        8: '40',
        9: '2',
        10: '50',
        11: '0',
      }),
      node('color', 0, 0, { 13: '#FF7F3F' }),
      node('color', 0, 0, { 13: '#000000' }),
    ],
  ];
  for (const base of bases) {
    const img = node('img_brush', null, 1, { 12: 'TOTAL' });
    const leaf = node('image', base.length, 0, {
      14: 'image1',
      15: '0',
      16: '0',
      17: 'REAL_PIC',
      18: '0',
    });
    const style = {
      ...source(),
      node: 4,
      fill_node: 8,
      fill_report: {
        brushes: [
          {
            part_kind: 'header',
            section_ordinal: null,
            element_index: 8,
            parent_element_index: 4,
            direct_children: 2,
            other_attributes: 0,
          },
        ],
        nodes: [...base, img, leaf],
      },
    };
    assert.deepEqual(tableBorderPaintPlan(style), {
      state: 'none',
      fill: {
        state: 'image',
        mode: 'TOTAL',
        resourceId: 'image1',
        rasterParity: 'unverified',
        decodeProfile: 'opaque-total-jpeg',
      },
    });
    for (const [target, slot, value] of [
      [img, 12, 'TILE'],
      [leaf, 15, '101'],
      [leaf, 18, '1'],
      [base[0], base.length === 1 ? 3 : 11, '1'],
    ]) {
      const old = target.raw[slot];
      target.raw[slot] = value;
      assert.equal(tableBorderPaintPlan(style).state, 'unavailable');
      target.raw[slot] = old;
    }
    leaf.raw[16] = '-50';
    assert.equal(tableBorderPaintPlan(style).fill.tone, 'look:0:-50:color');
    leaf.parent_node_index = 0;
    assert.equal(tableBorderPaintPlan(style).state, 'unavailable');
  }
});

test('겹쳐 있는 하단 틀은 앞 표에 그릴 것이 없을 때만 글줄 자리를 공유한다', () => {
  function frame(tableNode, hostParagraph, height) {
    return {
      inline: false,
      splitMode: 'whole',
      host: { text: ' \ufffc' },
      table: {
        section: 0,
        tableNode,
        hostParagraph,
        rows: 1,
        columns: 1,
        anchorUnit: 1,
        pagination: { page_break: 'none' },
        cells: [{ listNode: tableNode + 1, paragraphs: [hostParagraph + 1] }],
        sourceGeometry: {
          geometry: {
            width: 5000,
            height,
            width_relative: 4,
            height_relative: 2,
            treat_as_character: false,
            horizontal_offset: 0,
            vertical_offset: 0,
          },
          vertical_relative: 1,
          vertical_alignment: 2,
          horizontal_relative: 2,
          horizontal_alignment: 1,
          hold_anchor: true,
          flow_with_text: true,
          allow_overlap: false,
          text_wrap: 1,
          out_margin: [0, 0, 0, 0],
        },
      },
    };
  }
  function shares(alter) {
    const first = frame(10, 0, 2500),
      last = frame(20, 3, 3600);
    const report = {
      section: 0,
      sourceOnly: true,
      cells: [{ table_node: 10, list_node: 11, style_index: 0 }],
      styles: [source()],
    };
    const content = {
      format: 'hwpx',
      tableBorderSources: [report],
      tables: [first.table, last.table],
      paragraphFlows: [0, 1, 2, 3, 4].map((paragraph) => ({ section: 0, paragraph })),
      paragraphs: [
        { section: 0, paragraph: 1, text: '', fieldLabels: [{ start: 0, end: 0 }] },
        { section: 0, paragraph: 4, text: '결재' },
      ],
    };
    const list = [first, last];
    alter?.(content, report, last.table.sourceGeometry, list);
    const before = structuredClone(content);
    markEmptyFootFrames(list, content);
    assert.deepEqual(content, before);
    assert.equal(last.emptyFootFrame, undefined);
    return !!first.emptyFootFrame;
  }
  assert.equal(shares(), true);
  function binary(change) {
    return shares((content) => {
      content.format = 'hwp5';
      delete content.tableBorderSources;
      content.hwp5BorderFillSources = [{ id: 1 }];
      for (const table of content.tables) {
        table.sourceGeometry.hold_anchor = null;
        table.layoutSource = {
          prevent_page_break: 1,
          table_record_node: table.tableNode,
          border_fill_id: 0,
          zone_count: 0,
          zones: [],
        };
        const cell = table.cells[0];
        cell.layoutSource = {
          table_record_node: table.tableNode,
          list_node: cell.listNode,
          border_fill_id: 0,
        };
      }
      change?.(content, content.tables[0]);
    });
  }
  assert.equal(binary(), true);
  for (const change of [
    (c, t) => (t.layoutSource.prevent_page_break = 0),
    (c, t) => (t.layoutSource.zone_count = 1),
    (c, t) => (t.layoutSource.zones = [[0, 0, 0, 0, 1]]),
    (c, t) => (t.cells[0].layoutSource.border_fill_id = 2),
    (c) => (c.hwp5BorderFillSourceError = 'unknown'),
    (c) => (c.paragraphFlows[2].page_break = true),
    (c) => (c.paragraphs[0].text = '확인'),
    (c) => (c.paragraphs[0].text = '\ufffc'),
  ])
    assert.equal(binary(change), false);
  for (const change of [
    (c) => {
      c.paragraphs[0].text = '새 글';
    },
    (c) => {
      c.paragraphs[0].text = '\ufffc';
    },
    (c) => {
      c.paragraphs[0].automaticNumbers = [{ unit: 0 }];
    },
    (c) => {
      c.paragraphFlows[2].page_break = true;
    },
    (c) => {
      c.tables[0].sourceCaption = {};
    },
    (c, r) => {
      r.styles[0] = solidStyle();
    },
    (c, r) => {
      r.styles[0].edges[0].style = 'SOLID';
    },
    (c, r) => {
      r.zones = [{ table_node: 10 }];
    },
    (c, r) => {
      r.cells = [];
    },
    (c, r, last) => {
      last.geometry.horizontal_offset++;
    },
    (c, r, last) => {
      last.geometry.height = 2400;
    },
    (c, r, last, entries) => {
      entries.pop();
    },
  ])
    assert.equal(shares(change), false);
});

test('표지의 빈 마지막 행은 커서까지 용지에 들어갈 때만 표시 높이를 줄인다', () => {
  const cell = {
    listNode: 12,
    row: 1,
    column: 0,
    columnSpan: 1,
    rowSpan: 1,
    height: 7500,
    sourceTextDirection: 0,
    sourceVerticalAlignment: 1,
    sourceMargin: { has_margin: false },
    paragraphs: [3],
  };
  const table = {
    section: 0,
    tableNode: 10,
    hostParagraph: 0,
    parentTableNode: null,
    rows: 2,
    columns: 1,
    sourceGeometry: { geometry: { treat_as_character: true }, in_margin: [0, 0, 150, 150] },
    pagination: { page_break: 'cell', cell_spacing: 0 },
    cells: [{ listNode: 11 }, cell],
  };
  const report = {
    section: 0,
    sourceOnly: true,
    cells: [{ table_node: 10, list_node: 12, style_index: 0 }],
    styles: [source()],
  };
  const content = {
    format: 'hwpx',
    tables: [table],
    paragraphs: [{ section: 0, paragraph: 3, text: '' }],
    tableBorderSources: [report],
  };
  const line = { section: 0, paragraph: 3, kind: 'text', text: '', y: 38, height: 20 };
  const measured = {
    grid: {
      rows: [900, 100],
      height: 1000,
      cells: [
        { listNode: 11, height: 900 },
        { listNode: 12, y: 900, height: 100 },
      ],
    },
    flows: new Map([[12, { height: 58, rows: [line] }]]),
  };
  const before = structuredClone({ measured, content });
  const fitted = fitEmptyTableTail(content, table, measured, 930);
  assert.deepEqual(fitted.grid.rows, [900, 30]);
  assert.equal(fitted.grid.cells[1].height, 30);
  assert.equal(fitted.flows.get(12).rows[0].y, 3);
  assert.deepEqual({ measured, content }, before);
  const binary = structuredClone(before);
  delete binary.content.tableBorderSources;
  binary.content.format = 'hwp5';
  const binaryTable = binary.content.tables[0];
  binaryTable.layoutSource = {
    table_record_node: 10,
    zone_count: 0,
    zones: [],
    table_extra_bytes: 0,
    border_fill_id: 2,
  };
  binaryTable.cells[1].layoutSource = {
    table_record_node: 10,
    list_node: 12,
    border_fill_id: 2,
    header: false,
    protected: false,
  };
  binary.content.hwp5BorderFillSources = [
    {
      id: 2,
      fill_known: true,
      unknown_fill_bytes: null,
      extra_bytes: 0,
      fill_flags: 0,
      additional_bytes: 0,
      pattern: null,
      gradient: null,
      image: null,
      attributes: 0,
      borders: Array.from({ length: 5 }, () => ({ kind: 0, width: 0, color: 0 })),
    },
  ];
  const copy = structuredClone(binary);
  const binaryFit = fitEmptyTableTail(binary.content, binaryTable, binary.measured, 930);
  assert.deepEqual(binaryFit.grid.rows, [900, 30]);
  assert.deepEqual(binaryFit.flows.get(12), fitted.flows.get(12));
  assert.deepEqual(binary, copy);
  for (const change of [
    (c, t) => t.layoutSource.zone_count++,
    (c, t) => t.layoutSource.zones.push([1, 0, 1, 0, 2]),
    (c, t) => t.layoutSource.table_extra_bytes++,
    (c, t) => (t.cells[1].layoutSource.header = true),
    (c, t) => (t.cells[1].layoutSource.protected = true),
    (c, t) => t.cells[1].layoutSource.list_node++,
    (c) => (c.hwp5BorderFillSources[0].borders[2].kind = 1),
    (c) => (c.hwp5BorderFillSources = []),
    (c) => (c.hwp5BorderFillSourceError = 'Incomplete'),
    (c) => (c.paragraphs[0].text = '서명'),
  ]) {
    const { content: c, measured: m } = structuredClone(binary);
    const t = c.tables[0];
    change(c, t);
    assert.equal(fitEmptyTableTail(c, t, m, 930), m);
  }
  for (const spare of [23, 0, 100, 110])
    assert.equal(fitEmptyTableTail(content, table, measured, 900 + spare), measured);
  for (const change of [
    (c) => (c.paragraphs[0].text = '결재'),
    (c) => (c.paragraphs[0].automaticNumbers = [{ unit: 0 }]),
    (c) => (c.tableBorderSources[0].styles[0] = solidStyle()),
    (c) => (c.tableBorderSources[0].styles[0].edges[2].style = 'SOLID'),
    (c) => (c.tableBorderSources[0].zones = [{ table_node: 10 }]),
    (c) => (c.tables[0].sourceCaption = {}),
    (c) => (c.tables[0].cells[1].rowSpan = 2),
    (c, m) => (m.flows.get(12).floatingDrawings = [{}]),
    (c, m) => (m.flows.get(12).rows[0].text = '기명'),
  ]) {
    const copy = structuredClone(before);
    change(copy.content, copy.measured);
    assert.equal(
      fitEmptyTableTail(copy.content, copy.content.tables[0], copy.measured, 930),
      copy.measured,
    );
  }
});
