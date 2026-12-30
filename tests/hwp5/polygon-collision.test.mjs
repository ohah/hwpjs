import assert from 'node:assert/strict';
import test from 'node:test';
import { drawingCollisionInventory } from '../../web/preview/drawing-collision-inventory.mjs';
import { previewRectangleLayers } from '../../web/preview/rectangle-layers.mjs';
import { drawingOutlinePoints } from '../../web/preview/drawing-outline-paint.mjs';

function shape(wrap) {
  const host = { section: 0, paragraph: 3, text: '\ufffc' };
  const origin = { section: 0, hostParagraph: 3, controlNode: 6, anchorUnit: 0 };
  const root = { ...origin, componentNode: 7, source: { kind_id: 0x24706f6c } };
  const source = {
    hwp5Polygon: true,
    group_context: null,
    polygon_closed: true,
    rendering_polygon: [
      [0, 0],
      [75, 0],
      [75, 7500],
      [0, 7500],
      [0, 0],
    ],
    flow: { text_wrap: wrap, z_order: 0, outside_margins: [0, 0, 0, 0] },
    geometry: {
      treat_as_character: false,
      width: 75,
      height: 7500,
      width_relative: 4,
      height_relative: 2,
      horizontal_offset: 0,
      vertical_offset: 750,
    },
    position: { relations: [0, 0, 0, 1], flags: [false, true, false, null] },
    stroke: { style: 1, width: 0, color: 0 },
    paint: { fill_node: null, shadow_type: 0 },
  };
  const polygon = { ...origin, drawingNode: 7, source };
  const content = { format: 'hwp5', hwp5Drawings: [root], polygons: [polygon], paragraphs: [host] };
  const paper = { x: 0, y: 0, width: 201, height: 300 };
  const row = {
    ...host,
    kind: 'text',
    startUnit: 0,
    endUnit: 1,
    x: 1,
    y: 10,
    width: 100,
    height: 14,
    pageOrdinal: 0,
    columnOrdinal: 0,
    referenceBoxes: { paper, page: paper, column: paper },
  };
  const layout = { state: 'paginated', pages: [{ ordinal: 0, section: 0, paper }], rows: [row] };
  return { content, layout, root, polygon };
}

test('a closed hairline polygon has a real contour and occupies its painted page', () => {
  for (const wrap of [2, 3]) {
    const { content, layout, polygon } = shape(wrap);
    const before = structuredClone(content);
    const layers = previewRectangleLayers(content, layout);
    assert.deepEqual(layers.unavailable, []);
    const painted = (wrap === 2 ? layers.behind : layers.front)[0];
    assert.deepEqual(painted.rectangle, { x: 100, y: 10, width: 1, height: 100 });
    const result = drawingCollisionInventory(content, layout);
    assert.equal(result.state, 'collected', result.error);
    assert.deepEqual(result.footprints, [
      { section: 0, node: 7, pageOrdinal: 0, kind: 'drawing', rectangle: painted.rectangle },
    ]);
    assert.deepEqual(content, before);
    for (const patch of [
      { polygon_closed: false },
      { hwp5Polygon: false },
      { stroke: { style: 2, width: 0, color: 0 } },
      { stroke: { style: 1, width: -1, color: 0 } },
    ]) {
      assert.equal(drawingOutlinePoints({ ...polygon.source, ...patch }, painted.origin), null);
    }
  }
});
test('missing, duplicate or unrelated polygon geometry cannot prove collision coverage', () => {
  for (const change of [
    (x) => x.layout.rows.splice(0),
    (x) => x.content.polygons.splice(0),
    (x) => x.content.polygons.push(x.polygon),
    (x) => x.root.source.kind_id++,
    (x) => x.root.controlNode++,
    (x) => x.root.anchorUnit++,
    (x) => x.root.hostParagraph++,
    (x) => x.root.componentNode++,
    (x) => x.root.section++,
    (x) => (x.polygon.source.flow.text_wrap = 0),
    (x) => (x.polygon.source.geometry.width = 0),
  ]) {
    const x = shape(2);
    change(x);
    assert.equal(drawingCollisionInventory(x.content, x.layout).state, 'unavailable');
  }
});

function groupWithLine() {
  const { content, layout, root, polygon } = shape(3);
  delete content.polygons;
  root.source = { kind_id: 0x24636f6e, component_node: 7 };
  const source = {
    container_node: 7,
    group_context: null,
    shape_children: [{ node: 8, kind: 'line' }],
    geometry: { ...polygon.source.geometry, width: 750, height: 750 },
    flow: { ...polygon.source.flow, outside_margins: [75, 0, 150, 0] },
    position: { relations: [0, 0, 0, 0], flags: [false, false, true, null] },
  };
  content.containers = [{ section: 0, containerNode: 7, hostParagraph: 3, anchorUnit: 0, source }];
  const line = {
    section: 0,
    paragraph: 3,
    anchorUnit: 0,
    anchorNode: 8,
    lineNode: 9,
    state: 'located',
    groupContext: { rootAnchor: 7, parentContainer: 7 },
    endpoints: [
      [0, 0],
      [1500, 1500],
    ],
    stroke: { color: 0, width: 150, style: 1 },
    placement: {
      geometry: { treatAsCharacter: false },
      position: source.position,
      flow: { textWrap: 3, zOrder: 0, outsideMargins: [0, 0, 0, 0] },
    },
  };
  content.lines = [line];
  layout.width = 201;
  layout.height = 300;
  return { content, layout, source, root, line };
}

test('a floating HWP5 group covers its margins and the stroke beyond its frame once', () => {
  const { content, layout } = groupWithLine();
  const before = structuredClone({ content, layout });
  const inventory = drawingCollisionInventory(content, layout);
  assert.equal(inventory.state, 'collected', inventory.error);
  // The offset starts at (0, 10). The margins move the line origin to (1, 12).
  assert.deepEqual(inventory.footprints, [
    {
      kind: 'group',
      section: 0,
      node: 7,
      pageOrdinal: 0,
      rectangle: { x: 0, y: 10, width: 22, height: 23 },
    },
  ]);
  assert.deepEqual([...inventory.groupNodes], ['0:7', '0:8']);
  assert.deepEqual({ content, layout }, before);
});

test('a grouped line must belong to the sole matching foreground group on this page', () => {
  for (const change of [
    (x) => x.content.lines.splice(0),
    (x) => x.content.lines.push(structuredClone(x.line)),
    (x) => x.line.groupContext.parentContainer++,
    (x) => x.line.groupContext.rootAnchor++,
    (x) => x.line.anchorNode++,
    (x) => x.line.paragraph++,
    (x) => x.line.anchorUnit++,
    (x) => (x.line.stroke.width = 0),
    (x) => x.source.shape_children.splice(0),
    (x) => x.source.shape_children.push({ node: 8, kind: 'line' }),
    (x) => (x.source.flow.text_wrap = 0),
    (x) => (x.source.has_caption = true),
    (x) => (x.source.flow.outside_margins[0] = -1),
    (x) => x.root.source.component_node++,
    (x) => x.root.source.kind_id++,
    (x) => x.root.hostParagraph++,
    (x) => x.layout.rows.push(structuredClone(x.layout.rows[0])),
    (x) => (x.layout.placedContainers = [{ section: 0, containerNode: 7, pageOrdinal: 0 }]),
  ]) {
    const x = groupWithLine();
    change(x);
    assert.equal(
      drawingCollisionInventory(x.content, x.layout).state,
      'unavailable',
      String(change),
    );
  }
});

test('a flat two-point frame in a paper form paints only the stored segment', () => {
  for (const axis of ['x', 'y'])
    for (const hwp5 of [true, false]) {
      const { content, layout, polygon } = shape(hwp5 ? 0 : 2);
      content.format = hwp5 ? 'hwp5' : 'hwpx';
      const s = polygon.source;
      s.position = { relations: [0, 0, 0, 0], flags: [false, true, true, hwp5 ? null : false] };
      s.geometry.width = 7500;
      s.hwpxPolygon = true;
      s.hwp5Polygon = hwp5;
      s.curved = false;
      s.polygon_closed = false;
      if (!hwp5) s.polygon_line_cap = 'butt';
      const end = axis === 'x' ? [750, 0] : [0, 750];
      s.rendering_polygon = [[0, 0], end];
      s.stroke.width = 150;
      if (hwp5) {
        const unverified = previewRectangleLayers(content, layout);
        assert.equal(unverified.unavailable[0].error, 'UnverifiedPolygonWrapReservation');
        layout.approximatePaperForm = true;
      }
      const before = structuredClone(content);
      const painted = previewRectangleLayers(content, layout);
      assert.deepEqual(painted.unavailable, []);
      assert.equal(painted.behind.length, 1);
      assert.deepEqual(
        painted.behind[0].rectangle,
        axis === 'x'
          ? { x: 0, y: 9, width: 10, height: 2 }
          : { x: -1, y: 10, width: 2, height: 10 },
      );
      assert.deepEqual(content, before);
      for (const bad of [
        { stroke: null },
        { curved: true },
        {
          rendering_polygon: [
            [0, 0],
            [0, 0],
          ],
        },
      ]) {
        polygon.source = { ...s, ...bad };
        assert.equal(previewRectangleLayers(content, layout).behind.length, 0);
      }
    }
});
