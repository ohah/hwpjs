import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewRectangleLayers } from '../../web/preview/rectangle-layers.mjs';
import { createRenderer } from '../../web/preview/renderer.mjs';
test('real renderer projects direct behind textbox and paints its complete layer before body', (t) => {
  const calls = [],
    frames = [],
    glyphs = [];
  const ctx = new Proxy(
    {
      measureText: (t) => ({
        width: t.length * 8,
        actualBoundingBoxAscent: 10,
        actualBoundingBoxDescent: 2,
      }),
      fillText(t, x, y) {
        calls.push(t);
        glyphs.push({ t, x, y });
      },
      fillRect() {
        if (this.fillStyle === '#abcdef') calls.push('FILL');
      },
      stroke() {
        if (this.strokeStyle === '#234567') calls.push('OUTLINE');
      },
      drawImage() {},
    },
    { get: (o, k) => o[k] ?? (() => {}) },
  );
  const canvas = { width: 800, height: 600, style: {}, dataset: {}, getContext: () => ctx };
  const viewport = Object.assign(new EventTarget(), {
    clientWidth: 800,
    clientHeight: 600,
    scrollTop: 0,
    scrollLeft: 0,
  });
  const source = {
    drawing_node: 9,
    paragraph: 1,
    anchor_unit: 0,
    transform_identity: true,
    group_context: null,
    caption: null,
    stroke: { style: 1, width: 75, color: 0x234567 },
    geometry: {
      width: 3000,
      height: 1500,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: false,
      horizontal_offset: 0,
      vertical_offset: 0,
    },
    position: { relations: [0, 0, 0, 0], flags: [false, false, true, false] },
    flow: { text_wrap: 2, text_flow: 0, z_order: 0, outside_margins: [0, 0, 0, 0] },
    rendering: { matrix: [1, 0, 0, 0, 1, 0], angle: 0, flip: [false, false], reverse: null },
    rendering_corners: [
      [0, 0],
      [3000, 0],
      [3000, 1500],
      [0, 1500],
    ],
    paint: { shadow_type: 0, fill_node: 11 },
    text: {
      list_node: 10,
      text_direction: 0,
      line_wrap: 0,
      vertical_alignment: 0,
      margin_present: true,
      margins: [0, 0, 0, 0],
    },
  };
  const content = {
    format: 'hwpx',
    limited: false,
    paragraphs: [
      { section: 0, paragraph: 0, text: '\ufffcBODY', editable: true, selectable: true },
      {
        section: 0,
        paragraph: 1,
        text: 'BOX',
        editable: true,
        selectable: true,
        drawingText: { drawingNode: 9, listNode: 10 },
      },
    ],
    drawings: [{ section: 0, drawingNode: 9, hostParagraph: 0, anchorUnit: 0, source }],
    containers: [],
    pictures: [],
    tables: [],
    fillBrushReports: [
      {
        section: 0,
        report: {
          brushes: [
            {
              element_index: 11,
              parent_element_index: 9,
              part_kind: 'section',
              section_ordinal: 0,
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
              raw: ['#abcdef', null, null, '0', ...Array(15).fill(null)],
            },
          ],
        },
      },
    ],
    pageSettings: [
      {
        section_ordinal: 0,
        width: 15000,
        height: 22500,
        orientation: 'widely',
        gutter_type: 'left_only',
        duplicate_margins: 0,
        margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
      },
    ],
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
      { section: 0, paragraph: 1, host: 'drawing', top_level: false, column_declaration: null },
    ],
  };
  const r = createRenderer(canvas, viewport, { style: {} }, () => {}, {
    requestFrame: (f) => (frames.push(f), frames.length),
    cancelFrame() {},
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    setInterval: () => 1,
    clearInterval() {},
  });
  t.after(() => r.close());
  r.show(content);
  let n = 0;
  while (frames.length) {
    if (++n > 30) throw Error('FrameLoop');
    frames.shift()();
  }
  const f = r.paintedFrame();
  if (process.env.HWPJS_TEST_EVIDENCE_DIR) {
    mkdirSync(process.env.HWPJS_TEST_EVIDENCE_DIR, { recursive: true });
    writeFileSync(
      join(process.env.HWPJS_TEST_EVIDENCE_DIR, 'behind-renderer-frame.json'),
      JSON.stringify(
        {
          calls,
          glyphs,
          mode: f?.layout?.pageLayoutMode,
          current: r.isPaintedFrameCurrent(),
          placed: f?.layout?.placedDrawings,
          rows: f?.layout?.rows,
          pageLayoutError: canvas.dataset.pageLayoutError,
        },
        null,
        2,
      ),
      { flag: 'wx' },
    );
  }
  assert.equal(f?.layout?.pageLayoutMode, 'measured-drawing-body');
  assert.equal(canvas.dataset.pageLayoutError, '');
  assert.equal(f.layout.placedDrawings.length, 1);
  assert.deepEqual(calls, ['FILL', 'OUTLINE', 'B', 'O', 'X', 'B', 'O', 'D', 'Y']);
  assert.equal(f.layout.rows.find((x) => x.drawingNode === 9).drawingPaintLayer, 'behind');
  const bs = glyphs.filter((g) => g.t === 'B');
  assert.equal(bs.length, 2);
  assert.equal(bs[0].x, bs[1].x);
  assert(Math.abs(bs[0].y - bs[1].y) < 12, 'ActualGlyphExtentsOverlap');
  assert.equal(r.isPaintedFrameCurrent(), true);
  const rect = f.layout.placedDrawings[0].rectangle;
  const point = { x: rect.x + 0.75, y: rect.y + 0.75 };
  assert.deepEqual(r.behindTextObjectAtLogicalPoint(point.x, point.y), {
    kind: 'drawing',
    section: 0,
    drawingNode: 9,
  });
  assert.deepEqual(f.behindTextObjectIntentAtLogicalPoint(point.x, point.y), {
    kind: 'drawing',
    section: 0,
    drawingNode: 9,
  });
  r.selectObject(null);
  while (frames.length) frames.shift()();
  const repainted = r.paintedFrame();
  assert.notEqual(repainted, f);
  assert.equal(r.canAcknowledgeObjectSelectionMode(f, repainted), true);
  assert.equal(r.canAcknowledgeObjectSelectionMode({}, repainted), false);
  r.setViewScale(1.25);
  while (frames.length) frames.shift()();
  assert.equal(r.canAcknowledgeObjectSelectionMode(f, r.paintedFrame()), false);
  const mixed = structuredClone(content);
  mixed.paragraphs[0].text = '\ufffc\ufffc' + 'body text '.repeat(32);
  mixed.drawings[0].source.flow.text_wrap = 0;
  mixed.polygons = [
    {
      section: 0,
      drawingNode: 13,
      anchorNode: 13,
      hostParagraph: 0,
      anchorUnit: 1,
      source: {
        ...source,
        hwpxPolygon: true,
        geometry: { ...source.geometry, horizontal_offset: 6000 },
        flow: { ...source.flow, text_wrap: 0, z_order: 1 },
        rendering_polygon: [
          [0, 0],
          [3000, 0],
          [1500, 1500],
        ],
        polygon_closed: false,
        paint: { shadow_type: 0, fill_node: null },
      },
    },
  ];
  const page = layoutPageContent(mixed, (text) => ({ width: text.length * 8, height: 18 }));
  assert.equal(page.state, 'paginated', JSON.stringify(page));
  assert.deepEqual(
    page.drawingWrapReservations.map((entry) => entry.drawingNode),
    [9, 13],
  );
  assert.deepEqual(page.placedDrawings[0].rectangle, page.drawingWrapReservations[0].rectangle);
  assert.deepEqual(
    previewRectangleLayers(mixed, page).front[0].rectangle,
    page.drawingWrapReservations[1].rectangle,
  );
  assert(page.rows.some((row) => row.drawingNode === 9 && row.text === 'BOX'));
  const polygon = mixed.polygons[0].source;
  polygon.position = { ...source.position, flags: [false, false, false, false] };
  polygon.geometry.horizontal_offset = 1000;
  polygon.geometry.vertical_offset = 1000;
  const collision = layoutPageContent(mixed, (text) => ({ width: text.length * 8, height: 18 }));
  assert.equal(collision.state, 'paginated', JSON.stringify(collision));
  const shifted = collision.drawingWrapReservations.find((item) => item.drawingNode === 13);
  assert(Math.abs(shifted.polygonShiftY - 500 / 75) < 1e-8);
  assert(Math.abs(shifted.rectangle.y - collision.placedDrawings[0].rectangle.y - 20) < 1e-8);
  const painted = previewRectangleLayers(mixed, collision);
  assert.equal(painted.front[0].origin.y, shifted.rectangle.y);
  assert.equal(polygon.geometry.vertical_offset, 1000);
  mixed.drawings[0].source.flow.text_wrap = 3;
  mixed.drawings[0].source.geometry.vertical_offset = 21000;
  polygon.geometry.vertical_offset = 20000;
  mixed.paragraphs[0].text = '\ufffc' + 'before '.repeat(20);
  const polygonOwner = { section: 0, paragraph: 2, text: '\ufffcNext page polygon' };
  mixed.paragraphs.push(polygonOwner);
  mixed.paragraphFlows.push({ ...mixed.paragraphFlows[0], paragraph: 2 });
  Object.assign(mixed.polygons[0], { hostParagraph: 2, anchorUnit: 0 });
  const next = layoutPageContent(mixed, (text) => ({ width: text.length * 8, height: 18 }));
  assert.equal(next.state, 'paginated', JSON.stringify(next));
  assert.equal(next.placedDrawings[0].pageOrdinal, 0);
  assert.equal(next.drawingWrapReservations[0].pageOrdinal, 1);
  assert.equal(previewRectangleLayers(mixed, next).front[0].pageOrdinal, 1);
  assert(
    next.rows.some((row) => row.paragraph === 2 && row.startUnit === 0 && row.pageOrdinal === 1),
  );
  assert.equal(polygon.geometry.vertical_offset, 20000);
  const sameHost = structuredClone(mixed);
  sameHost.paragraphs[0].text = '\ufffc' + sameHost.paragraphs[0].text;
  sameHost.paragraphs[2].text = 'Body on original page';
  sameHost.drawings[0].anchorUnit = 1;
  Object.assign(sameHost.polygons[0], { hostParagraph: 0, anchorUnit: 0 });
  const reverse = layoutPageContent(sameHost, (text) => ({ width: text.length * 8, height: 18 }));
  assert.equal(reverse.state, 'paginated', JSON.stringify(reverse));
  assert.equal(reverse.placedDrawings[0].pageOrdinal, 1);
  assert.equal(reverse.drawingWrapReservations[0].pageOrdinal, 0);
  assert(
    reverse.rows.some(
      (row) =>
        row.paragraph === 0 && row.startUnit === 0 && row.endUnit === 1 && row.pageOrdinal === 0,
    ),
  );
  assert(
    reverse.rows.some((row) => row.paragraph === 0 && row.startUnit === 1 && row.pageOrdinal === 1),
  );
  const automatic = '\ufffc' + 'before '.repeat(20);
  sameHost.paragraphs[0].text = automatic + '\ufffcnext page';
  sameHost.drawings[0].anchorUnit = 0;
  sameHost.polygons[0].anchorUnit = automatic.length;
  const wrapped = layoutPageContent(sameHost, (text) => ({ width: text.length * 8, height: 18 }));
  assert.equal(wrapped.state, 'paginated', JSON.stringify(wrapped));
  assert.equal(wrapped.placedDrawings[0].pageOrdinal, 0);
  assert.equal(wrapped.drawingWrapReservations[0].pageOrdinal, 1);
  const hostRows = wrapped.rows.filter((row) => row.kind === 'text' && row.paragraph === 0);
  assert.equal(hostRows.map((row) => row.text).join(''), sameHost.paragraphs[0].text);
  assert(
    hostRows.some(
      (row) =>
        row.pageOrdinal === 1 &&
        row.startUnit <= automatic.length &&
        row.endUnit > automatic.length,
    ),
  );
  const prefixOnSameLine = '\ufffc앞😀 ';
  sameHost.paragraphs[0].text = prefixOnSameLine + '\ufffc둘째 쪽';
  sameHost.polygons[0].anchorUnit = prefixOnSameLine.length;
  for (const text_wrap of [0, 1]) {
    sameHost.polygons[0].source.flow.text_wrap = text_wrap;
    const sameLine = layoutPageContent(sameHost, (text) => ({
      width: text.length * 8,
      height: 18,
    }));
    assert.equal(sameLine.state, 'paginated', JSON.stringify(sameLine));
    assert.equal(sameLine.placedDrawings[0].pageOrdinal, 0);
    assert.equal(sameLine.drawingWrapReservations[0].pageOrdinal, 1);
    const rows = sameLine.rows.filter((row) => row.kind === 'text' && row.paragraph === 0);
    assert.deepEqual(
      rows.map(({ text, pageOrdinal }) => [text, pageOrdinal]),
      [
        [prefixOnSameLine, 0],
        ['\ufffc둘째 쪽', 1],
      ],
    );
  }
  sameHost.polygons[0].source.flow.text_wrap = 0;
  const prefix = '\ufffcbefore the break\n';
  sameHost.paragraphs[0].text = prefix + '\ufffcnext page';
  sameHost.drawings[0].anchorUnit = 0;
  sameHost.polygons[0].anchorUnit = prefix.length;
  const split = layoutPageContent(sameHost, (text) => ({ width: text.length * 8, height: 18 }));
  assert.equal(split.state, 'paginated', JSON.stringify(split));
  assert.equal(split.placedDrawings[0].pageOrdinal, 0);
  assert.equal(split.drawingWrapReservations[0].pageOrdinal, 1);
  assert(
    split.rows.some((row) => row.paragraph === 0 && row.startUnit === 0 && row.pageOrdinal === 0),
  );
  assert(
    split.rows.some(
      (row) => row.paragraph === 0 && row.startUnit === prefix.length && row.pageOrdinal === 1,
    ),
  );
});
