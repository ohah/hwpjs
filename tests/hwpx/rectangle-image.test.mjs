import test from 'node:test';
import assert from 'node:assert/strict';
import { drawingFillPlan } from '../../web/preview/drawing-fill-plan.mjs';
import { paintDrawingFill } from '../../web/preview/drawing-fill-paint.mjs';
import { readHwp5TableBackgroundBytes } from '../../web/preview/hwp5-table-border-plan.mjs';
import {
  rectangleImageTarget,
  rectangleImageId,
  visibleRectangleImages,
} from '../../web/preview/rectangle-image.mjs';

const source = {
  group_context: null,
  rectangle: {},
  geometry: { width: 30, height: 15 },
  rendering: { matrix: [1, 0, 0, 0, 1, 0], angle: 0, reverse: null, flip: [false, false] },
  rendering_corners: [
    [0, 0],
    [30, 0],
    [30, 15],
    [0, 15],
  ],
  paint: { fill_node: 9, shadow_type: 0 },
};
const drawing = { source, section: 2, drawingNode: 8 };
const rectangle = { x: 5, y: 102, width: 30, height: 15 };
function brush() {
  const node = (kind, raw) => ({
    kind,
    brush_index: 0,
    other_attributes: 0,
    unknown_enums: 0,
    direct_children: 0,
    parent_node_index: null,
    raw,
  });
  const nodes = [
    node('win_brush', ['#fedcba', '#000000', null, '0']),
    { ...node('img_brush', { 12: 'TOTAL' }), direct_children: 1 },
    {
      ...node('image', { 14: 'pic', 15: '0', 16: '0', 17: 'REAL_PIC', 18: '0' }),
      parent_node_index: 1,
    },
  ];
  for (const n of nodes) n.raw = Object.assign([], n.raw);
  const brushes = [
    {
      element_index: 9,
      parent_element_index: 8,
      part_kind: 'section',
      section_ordinal: 2,
      direct_children: 2,
      other_attributes: 0,
    },
  ];
  return { fillBrushReports: [{ section: 2, report: { brushes, nodes } }] };
}

test('a solid and a TOTAL image use their own rectangle and bitmap after scroll', () => {
  const fill = drawingFillPlan(brush(), drawing);
  assert.deepEqual(fill, {
    state: 'image',
    mode: 'TOTAL',
    resourceId: 'pic',
    baseColor: '#fedcba',
    rasterParity: 'unverified',
  });
  const item = { drawing, rectangle, fill };
  const target = { section: 2, listNode: 0xe0000008 };
  assert.deepEqual(rectangleImageTarget(item), target);
  const metrics = {
    logicalScrollLeft: 0,
    logicalScrollTop: 0,
    logicalWidth: 50,
    logicalHeight: 100,
  };
  assert.deepEqual(visibleRectangleImages([item], metrics), []);
  assert.deepEqual(visibleRectangleImages([item], { ...metrics, logicalScrollTop: 100 }), [target]);
  for (const node of [0xdfffffff, 0xf0000000, 0xffffffff, 0xe0000000 + 0.5])
    assert.equal(rectangleImageId(node), null);
  const seen = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    clip() {},
    rect(...a) {
      seen.push(a);
    },
    drawImage(...a) {
      seen.push(a);
    },
    fillRect(...a) {
      seen.push([this.fillStyle, ...a]);
    },
  };
  assert.equal(paintDrawingFill(ctx, item, 100), false);
  assert.deepEqual(seen, []);
  const bitmap = { width: 50, height: 50 };
  assert.equal(paintDrawingFill(ctx, item, 100, undefined, bitmap), true);
  assert.deepEqual(seen, [
    ['#fedcba', 5, 2, 30, 15],
    [5, 2, 30, 15],
    [bitmap, 5, 2, 30, 15],
  ]);
});

test('wrong image ancestry, tone, rotation and alpha cannot silently become solid', () => {
  for (const change of [
    (n) => (n[2].parent_node_index = 0),
    (n) => (n[1].raw[12] = 'TILE'),
    (n) => (n[0].raw[3] = '1'),
    (n) => (n[2].raw[15] = '25'),
    (n) => (n[2].raw[18] = '1'),
    (n) => (n[2].raw[14] = ''),
    (_, s) => (s.rendering.angle = 90),
    (_, s) => (s.group_context = {}),
  ]) {
    const content = brush(),
      row = structuredClone(drawing);
    change(content.fillBrushReports[0].report.nodes, row.source);
    assert.equal(drawingFillPlan(content, row).state, 'unavailable');
  }
});

test('the HWP5 image reader resolves a unique rectangle in the current section before reading BinData', () => {
  const kind_id = 0x24726563;
  const component_node = 8,
    owner_node = 7;
  const style = {
    owner_node,
    component_node,
    fill_flags: 3,
    fill_known: true,
    extra_bytes: 0,
    additional_bytes: 0,
    metadata: { reserved: 0 },
    alpha: { pattern: 0, image: 0 },
    shadow: { kind: 0 },
    image: { mode: 5, picture: { bin_data_id: 21, effect: 0, contrast: 0, brightness: 0 } },
    pattern: { kind: -1, background: 0xbadcfe },
  };
  const reads = [];
  const editor = {
    drawingSources: (section) =>
      section === 2 ? [{ control_node: owner_node, component_node, kind_id }] : [],
    drawingComponentSources: () => [{ component_node, owner_node, kind_id, second_id: kind_id }],
    drawingRectangleCorners: () => [{ component_node }],
    drawingStyleSources: () => [style],
    fileVersion: () => 0x05010001,
    binaryResource: (id, limits) => reads.push([id, limits.maxBytes]),
  };
  const read = (patch = {}) => readHwp5TableBackgroundBytes({ ...editor, ...patch }, 2, 0xe0000008);
  read();
  assert.throws(() => read({ drawingStyleSources: () => [style, style] }), /Owner/);
  assert.throws(() => read({ drawingRectangleCorners: () => [] }), /Owner/);
  style.owner_node = 3;
  assert.throws(() => read(), /Owner/);
  style.owner_node = owner_node;
  style.image.picture.contrast = 5;
  assert.throws(() => read(), /Fill/);
  assert.deepEqual(reads, [[21, 32 * 1024 * 1024]]);
});
