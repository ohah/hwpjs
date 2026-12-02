import assert from 'node:assert/strict';
import test from 'node:test';
import { paintDrawingOutline } from '../../web/preview/drawing-outline-paint.mjs';
import { createDrawingPropertiesObservationQuery } from '../../web/preview/drawing-observation.mjs';
import { paintedPolygonSelectionFrame } from '../../web/preview/drawing-stroke-selection.mjs';
import { attachHwpxPolygons } from '../../web/preview/polygon-content.mjs';

test('HWPX polygon projects current source points once and preserves physical path order', () => {
  const raw = {
    node: 12,
    owner: { paragraph: 1, anchor_node: 12, anchor_unit: 1 },
    has_owned_content: false,
    end_cap: 'ROUND',
    points: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 50, y: 100 },
      { x: 0, y: 0 },
    ],
    common: {
      group_context: null,
      geometry: { treat_as_character: false },
      position: { flags: [false] },
      flow: { text_wrap: 2 },
      rendering: {
        matrix: [2, 0, 75, 0, 3, 150],
        matrix_error: null,
        angle: 0,
        reverse: null,
        flip: [false, false],
      },
      stroke: { width: 0, style: 1, color: 0x223344 },
    },
  };
  const content = {
    format: 'hwpx',
    drawings: [],
    paragraphs: [{ section: 0, paragraph: 0, text: 'a\ufffcb' }],
  };
  attachHwpxPolygons(
    { polygonSources: () => [raw, { ...raw, node: 13, has_owned_content: true }] },
    content,
  );
  assert.deepEqual(content.polygonSourceErrors, [
    { section: 0, drawingNode: 13, error: 'UnsupportedPolygonDisplaySource' },
  ]);
  const [polygon] = content.polygons;
  assert.deepEqual(polygon.source.rendering_polygon, [
    [75, 150],
    [275, 150],
    [175, 450],
    [75, 150],
  ]);
  assert.equal(polygon.source.polygon_closed, true);
  const path = [];
  const ctx = {
    save() {},
    restore() {},
    setLineDash() {},
    beginPath() {},
    moveTo(x, y) {
      path.push([x, y]);
    },
    lineTo(x, y) {
      path.push([x, y]);
    },
    closePath() {
      path.push('close');
    },
    stroke() {
      path.push('stroke');
    },
  };
  assert.equal(paintDrawingOutline(ctx, polygon.source, { x: 10, y: 20 }), true);
  assert.deepEqual(path, [
    [11, 22],
    [10 + 11 / 3, 22],
    [10 + 7 / 3, 26],
    [11, 22],
    'close',
    'stroke',
  ]);
  assert.equal(ctx.lineCap, 'round');
  assert.equal(ctx.lineWidth, 0.5);

  const observed = createDrawingPropertiesObservationQuery(content).get(0, 12);
  assert.equal(observed?.geometryOnly, true);
  const item = {
    drawing: polygon,
    origin: { x: 10, y: 20 },
    rectangle: { x: 11, y: 22, width: 8 / 3, height: 4 },
  };
  assert.equal(paintedPolygonSelectionFrame(item, observed.row, false, false), null);
  const frame = paintedPolygonSelectionFrame(item, observed.row, true, true);
  assert.equal(frame.polygonBehind, true);
  assert.equal(frame.hit(11.65, 24, 0.1), true);
  assert.equal(frame.hit(13.6, 25.9, 0.1), false);
});
