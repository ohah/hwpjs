import { hwp5TableBorderPaintPlan } from '../../web/preview/hwp5-table-border-plan.mjs';
import { sharedTableDashPlans } from '../../web/preview/shared-table-dash.mjs';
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
test('table solid fill retains exact header owner and paints before strokes', () => {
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
  for (const patch of [
    { center_line: 'HORIZONTAL' },
    { slash: 'SLASH' },
    { back_slash: 'BACK_SLASH' },
  ]) {
    const decorated = { ...structuredClone(style), ...patch };
    decorated.edges[0] = { style: 'SOLID', width: '0.12 mm', color: '#2973a1' };
    assert.deepEqual(tableBorderPaintPlan(decorated), {
      state: 'strokes',
      strokes: [{ edge: 0, width: (0.12 * 96) / 25.4, color: '#2973a1' }],
      fill: { state: 'solid', color: '#123456' },
      diagonalDiagnostic: { state: 'unsupported', reason: 'UnsupportedTableDiagonalShape' },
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
  // Unknown/missing diagonal shape must remain visible as a diagnostic even
  // when the independent orthogonal plan correctly contains no strokes.
  for (const patch of [{ slash: 'SLASH' }, { center_line: null }])
    assert.deepEqual(tableBorderPaintPlan({ ...source(), ...patch }), {
      state: 'none',
      diagonalDiagnostic: { state: 'unsupported', reason: 'UnsupportedTableDiagonalShape' },
    });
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

test('a measured shared HWPX DASH edge emits one physical dotted stroke with phase', () => {
  const bottom = source();
  const top = source();
  bottom.edges[3] = top.edges[2] = { style: 'DASH', width: '0.12 mm', color: '#000000' };
  const upper = {
    section: 0,
    tableNode: 10,
    listNode: 11,
    pageOrdinal: 0,
    x: 40,
    y: 50,
    width: 70,
    height: 30,
  };
  const lower = { ...upper, listNode: 12, y: 80 };
  const index = {
    available: true,
    hasSharedDashes: true,
    cells: new Map([
      ['0:10:11', tableBorderPaintPlan(bottom)],
      ['0:10:12', tableBorderPaintPlan(top)],
    ]),
  };
  const sheet = { section: 0, ordinal: 0, x: 20, y: 20, width: 200, height: 300 };
  const scene = [upper, lower].map((item) => ({ kind: 'box', item }));
  const resolved = sharedTableDashPlans(scene, index, sheet);
  assert.equal(resolved.get(upper)?.state, 'none');
  assert.equal(resolved.has(lower), false);
  const operations = [];
  const ctx = new Proxy(
    {},
    {
      set(target, key, value) {
        target[key] = value;
        operations.push([key, value]);
        return true;
      },
      get(target, key) {
        return target[key] ?? ((...args) => operations.push([key, ...args]));
      },
    },
  );
  assert.equal(paintTableBorder(ctx, upper, resolved.get(upper), 20), true);
  assert.equal(paintTableBorder(ctx, lower, index.cells.get('0:10:12'), 20), true);
  assert.equal(operations.filter(([name]) => name === 'stroke').length, 1);
  assert.deepEqual(
    operations.findLast(([name]) => name === 'setLineDash'),
    ['setLineDash', [0.64, 0.96]],
  );
  assert.deepEqual(
    operations.find(([name]) => name === 'lineWidth'),
    ['lineWidth', 0.48],
  );
  assert.deepEqual(
    operations.find(([name]) => name === 'moveTo'),
    ['moveTo', 39.84, 60],
  );
  assert.deepEqual(
    operations.find(([name]) => name === 'lineTo'),
    ['lineTo', 110, 60],
  );
  for (const invalid of [[scene[0]], [{ ...scene[0], item: { ...upper, x: 41 } }, scene[1]]]) {
    const result = sharedTableDashPlans(invalid, index, sheet);
    assert(invalid.every(({ item }) => result.get(item)?.state === 'unavailable'));
  }
  const clipped = sharedTableDashPlans(scene, index, { ...sheet, x: 40 });
  assert(
    clipped.get(upper)?.state === 'unavailable' && clipped.get(lower)?.state === 'unavailable',
  );
});

test('HWP5 raw dotted style admits only the measured horizontal width', () => {
  const style = {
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
  };
  style.borders[3] = { kind: 3, width: 1, color: 0 };
  assert.deepEqual(hwp5TableBorderPaintPlan(style), {
    state: 'strokes',
    strokes: [{ edge: 3, width: (0.12 * 96) / 25.4, color: '#000000', pattern: 'dotted' }],
  });
  style.borders[3].width = 2;
  assert.equal(hwp5TableBorderPaintPlan(style).state, 'unavailable');
  style.borders[3] = { kind: 0, width: 0, color: 0 };
  style.borders[0] = { kind: 3, width: 1, color: 0 };
  assert.equal(hwp5TableBorderPaintPlan(style).state, 'unavailable');
});

test('authored vertical DOT keeps measured phase, a mixed edge and the repeated terminal seam', () => {
  const dot = { style: 'DOT', width: '0.2 mm', color: '#000000' };
  const solid = { ...dot, style: 'SOLID' };
  const boxes = [40, 70, 100, 130].map((x, i) => ({
    section: 0,
    tableNode: 10,
    listNode: 11 + i,
    pageOrdinal: 0,
    x,
    y: 50,
    width: 30,
    height: 30,
  }));
  const styles = [
    [null, dot],
    [dot, solid],
    [dot, dot],
    [dot, solid],
  ].map((edges) => {
    const style = source();
    for (const [edge, ink] of edges.entries()) if (ink) style.edges[edge] = ink;
    return style;
  });
  const plans = styles.map(tableBorderPaintPlan);
  const index = {
    available: true,
    hasSharedDashes: true,
    cells: new Map(plans.map((plan, i) => [`0:10:${11 + i}`, plan])),
  };
  const sheet = { section: 0, ordinal: 0, x: 20, y: 20, width: 180, height: 300 };
  const scene = boxes.map((item) => ({ kind: 'box', item }));
  const resolved = sharedTableDashPlans(scene, index, sheet);
  assert.equal(resolved.get(boxes[0])?.state, 'none');
  assert.equal(resolved.size, 1);
  const strokes = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    setLineDash(dash) {
      this.dash = dash;
    },
    moveTo(x, y) {
      this.start = [x, y];
    },
    lineTo(x, y) {
      this.end = [x, y];
    },
    stroke() {
      strokes.push([this.start, this.end, this.lineWidth, this.dash]);
    },
  };
  for (const [i, box] of boxes.entries())
    assert.equal(paintTableBorder(ctx, box, resolved.get(box) ?? plans[i], 20), true);
  const dots = strokes.filter((stroke) => stroke[3].length);
  assert.deepEqual(
    dots.map(([start, end]) => [start, end]),
    [70, 100, 130, 130].map((x) => [
      [x, 30],
      [x, 60],
    ]),
  );
  assert.ok(dots.every((stroke) => stroke[2] === 0.8));
  assert.deepEqual(dots[0][3], [5.436, (2.518 * 4) / 3]);
  assert.deepEqual(
    strokes.filter((stroke) => !stroke[3].length).map((stroke) => stroke[0]),
    [
      [100, 30],
      [160, 30],
    ],
  );
  const misaligned = [{ ...scene[0], item: { ...boxes[0], y: 51 } }, ...scene.slice(1)];
  for (const { item } of misaligned.slice(0, 2))
    assert.equal(sharedTableDashPlans(misaligned, index, sheet).get(item)?.state, 'unavailable');
  for (const [edge, invalidDot] of [
    [2, dot],
    [0, { ...dot, width: '0.1 mm' }],
  ]) {
    const style = source();
    style.edges[edge] = invalidDot;
    assert.equal(tableBorderPaintPlan(style).state, 'unavailable');
  }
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
      [leaf, 15, '10'],
      [leaf, 18, '1'],
      [base[0], base.length === 1 ? 3 : 11, '1'],
    ]) {
      const old = target.raw[slot];
      target.raw[slot] = value;
      assert.equal(tableBorderPaintPlan(style).state, 'unavailable');
      target.raw[slot] = old;
    }
    leaf.parent_node_index = 0;
    assert.equal(tableBorderPaintPlan(style).state, 'unavailable');
  }
});
