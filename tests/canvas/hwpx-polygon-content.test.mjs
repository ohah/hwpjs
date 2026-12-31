import assert from 'node:assert/strict';
import test from 'node:test';
import { paintDrawingOutline } from '../../web/preview/drawing-outline-paint.mjs';
import { createDrawingPropertiesObservationQuery } from '../../web/preview/drawing-observation.mjs';
import { paintedPolygonSelectionFrame } from '../../web/preview/drawing-stroke-selection.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewRectangleLayers } from '../../web/preview/rectangle-layers.mjs';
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
  assert.equal(polygon.source.paperFormWrap, undefined);
  const form = { ...content, paragraphs: structuredClone(content.paragraphs) };
  const through = { ...raw, common: { ...raw.common, flow: { text_wrap: 5 } } };
  attachHwpxPolygons({ polygonSources: () => [through] }, form);
  assert.equal(form.polygons[0].source.paperFormWrap, true);
  assert.equal(form.polygons[0].source.flow.text_wrap, 2);
  assert.equal(through.common.flow.text_wrap, 5);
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

  const grouped = {
    ...raw,
    node: 15,
    owner: { ...raw.owner, anchor_node: 14 },
    points: raw.points.slice(0, 3),
    common: {
      ...raw.common,
      flow: { text_wrap: 3 },
      group_context: { root_anchor: 14, parent_container: 14 },
    },
  };
  attachHwpxPolygons({ polygonSources: () => [grouped] }, content);
  assert.deepEqual(content.polygonSourceErrors, []);
  assert.equal(content.polygons[0].anchorNode, 14);
  assert.equal(content.polygons[0].source.polygon_closed, false);
  assert.deepEqual(content.polygons[0].source.rendering_polygon, [
    [75, 150],
    [275, 150],
    [175, 450],
  ]);
});

test('HWPX wrapped polygons use the same reserved rectangle for layout and paint', () => {
  const content = {
    format: 'hwpx',
    drawings: [],
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' + 'body text '.repeat(80) }],
    paragraphFlows: [
      {
        section: 0,
        paragraph: 0,
        host: 'body',
        top_level: true,
        single_column: true,
        page_break: false,
        column_break: false,
      },
    ],
    pageSettings: [
      {
        section_ordinal: 0,
        width: 45000,
        height: 60000,
        duplicate_margins: 0,
        margin: {
          left: 4500,
          right: 4500,
          top: 4500,
          bottom: 4500,
          gutter: 0,
          header: 0,
          footer: 0,
        },
        orientation: 'widely',
        gutter_type: 'left_only',
      },
    ],
  };
  const raw = {
    node: 12,
    owner: { paragraph: 1, anchor_node: 12, anchor_unit: 0 },
    points: [
      { x: 0, y: 0 },
      { x: 9000, y: 0 },
      { x: 4500, y: 7500 },
    ],
    common: {
      group_context: null,
      geometry: {
        treat_as_character: false,
        width_relative: 4,
        height_relative: 2,
        width: 9000,
        height: 7500,
        horizontal_offset: 12000,
        vertical_offset: 4800,
      },
      position: { flags: [false, false, true, false], relations: [0, 0, 0, 0] },
      rendering: {
        matrix: [1, 0, 0, 0, 1, 0],
        angle: 0,
        reverse: null,
        matrix_error: null,
        flip: [false, false],
      },
      stroke: { width: 33, style: 1, color: 0 },
      paint: { shadow_type: 0, fill_node: null },
    },
  };
  const measure = (text) => ({ width: text.length * 8, height: 18 });
  for (const text_wrap of [0, 1]) {
    raw.common.flow = { text_wrap, text_flow: 0, z_order: 0, outside_margins: [0, 0, 0, 0] };
    attachHwpxPolygons({ polygonSources: () => [raw] }, content);
    assert.deepEqual(content.polygonSourceErrors, []);
    const layout = layoutPageContent(content, measure);
    assert.equal(layout.state, 'paginated', JSON.stringify(layout));
    const [reservation] = layout.drawingWrapReservations;
    assert.equal(reservation.flow.textWrap, text_wrap);
    const layers = previewRectangleLayers(content, layout);
    assert.deepEqual(layers.unavailable, []);
    assert.deepEqual(layers.front[0].rectangle, reservation.rectangle);
    assert.equal(
      previewRectangleLayers(content, { ...layout, drawingWrapReservations: [] }).front.length,
      0,
    );
  }
});

test('a grouped segment can have a singular matrix and still paints at its root origin', () => {
  const raw = {
    node: 12,
    owner: { paragraph: 1, anchor_node: 10, anchor_unit: 0 },
    points: [
      { x: 0, y: 0 },
      { x: 750, y: 0 },
    ],
    end_cap: 'FLAT',
    curved: false,
    has_owned_content: false,
    common: {
      group_context: { depth: 1, root_anchor: 10, parent_container: 10 },
      geometry: { treat_as_character: null },
      flow: { text_wrap: 1 },
      rendering: {
        matrix: [1, 0, 75, 0, 0, 150],
        matrix_error: null,
        angle: 0,
        reverse: null,
        flip: [false, false],
      },
      stroke: { color: 0xff0000, style: 1, width: 150 },
      stroke_style: 1,
      stroke_error: null,
      paint: { shadow_type: 0, fill_node: null },
    },
  };
  const root = {
    container_node: 10,
    group_context: null,
    geometry: {
      treat_as_character: false,
      width: 1500,
      height: 1500,
      width_relative: 4,
      height_relative: 2,
      horizontal_offset: 150,
      vertical_offset: 75,
    },
    flow: { text_wrap: 3, z_order: 8 },
    position: { relations: [0, 0, 0, 0] },
  };
  const content = {
    format: 'hwpx',
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }],
    containers: [{ section: 0, containerNode: 10, source: root }],
  };
  const layout = {
    rows: [
      {
        kind: 'text',
        section: 0,
        paragraph: 0,
        startUnit: 0,
        endUnit: 1,
        pageOrdinal: 0,
        x: 5,
        y: 9,
        width: 40,
        height: 20,
        referenceBoxes: { paper: { x: 10, y: 40, width: 100, height: 200 } },
      },
    ],
  };
  const project = () => attachHwpxPolygons({ polygonSources: () => [raw] }, content);
  project();
  assert.deepEqual(content.polygonSourceErrors, []);
  const layers = previewRectangleLayers(content, layout);
  assert.deepEqual(layers.unavailable, []);
  assert.equal(layers.front.length, 1);
  const [item] = layers.front;
  assert.equal(item.zOrder, 8);
  assert.deepEqual(item.rectangle, { x: 13, y: 42, width: 10, height: 2 });
  const points = [];
  assert.equal(
    paintDrawingOutline(
      {
        save() {},
        restore() {},
        setLineDash() {},
        beginPath() {},
        stroke() {},
        moveTo(...p) {
          points.push(p);
        },
        lineTo(...p) {
          points.push(p);
        },
      },
      item.drawing.source,
      item.origin,
    ),
    true,
  );
  assert.deepEqual(points, [
    [13, 43],
    [23, 43],
  ]);
  raw.common.rendering.matrix = [0, 0, 75, 1, 0, 150];
  project();
  assert.deepEqual(previewRectangleLayers(content, layout).front[0].rectangle, {
    x: 12,
    y: 43,
    width: 2,
    height: 10,
  });
  raw.common.rendering.matrix = [0, 0, 75, 0, 0, 150];
  project();
  assert.equal(content.polygons.length, 0);
  assert.equal(content.polygonSourceErrors.length, 1);
  raw.common.rendering.matrix = [1, 0, 75, 0, 0, 150];
  raw.owner.anchor_node = 11;
  project();
  assert.equal(content.polygons.length, 0);
  assert.equal(content.polygonSourceErrors.length, 1);
});
