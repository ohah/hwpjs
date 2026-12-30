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
