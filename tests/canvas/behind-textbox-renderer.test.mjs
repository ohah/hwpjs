import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { sameGroupedCurveTextOwner } from '../../web/preview/grouped-curve-text-owner.mjs';
import { groupAtPaintedChild } from '../../web/preview/group-selection.mjs';
import {
  paintedEllipseHitGeometry,
  paintedLineHitGeometry,
} from '../../web/preview/drawing-stroke-selection.mjs';
import { groupedPaintOrder } from '../../web/preview/grouped-paint-order.mjs';
import { projectNestedGroupCaptions } from '../../web/preview/nested-group-caption-projection.mjs';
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

test('nested floating captions reserve descendant bounds and their own line gaps', () => {
  const root = { section: 0, containerNode: 10 };
  const captionOwner = (containerNode, captionNode, listNode) => ({
    section: 0,
    containerNode,
    source: {
      container_node: containerNode,
      group_context: { root_anchor: 10 },
      has_caption: true,
      caption: {
        caption_node: captionNode,
        list_node: listNode,
        side: 3,
        full_size: false,
        gap: 150,
        text_direction: 0,
        line_wrap: 0,
      },
    },
  });
  const outer = captionOwner(20, 21, 22);
  const inner = captionOwner(30, 31, 32);
  const paragraph = (id, owner, text) => ({
    section: 0,
    paragraph: id,
    text,
    drawingCaption: {
      drawingNode: owner.containerNode,
      captionNode: owner.source.caption.caption_node,
      listNode: owner.source.caption.list_node,
    },
  });
  const descendants = [
    { node: 20, parent: 10, kind: 'container' },
    { node: 21, parent: 20, kind: 'caption' },
    { node: 30, parent: 20, kind: 'container' },
    { node: 31, parent: 30, kind: 'caption' },
    { node: 40, parent: 30, kind: 'ellipse' },
  ];
  const placement = { section: 0, containerNode: 10, pageOrdinal: 2, columnOrdinal: 1 };
  const members = [{ node: 40, rectangle: { x: 100, y: 150, width: 80, height: 40 } }];
  const paragraphs = [paragraph(3, outer, '바깥'), paragraph(4, inner, '안쪽')];
  const project = (sourceMembers, budget = 10) =>
    projectNestedGroupCaptions(
      root,
      descendants,
      [root, outer, inner],
      placement,
      sourceMembers,
      paragraphs,
      (text) => ({ width: text.length * 8, height: 18 }),
      budget,
    );
  const result = project(members);
  assert.equal(result.state, 'positioned', JSON.stringify(result));
  const [first, second] = result.rows;
  assert.deepEqual(
    result.rows.map(({ text, drawingNode, pageOrdinal, columnOrdinal }) => [
      text,
      drawingNode,
      pageOrdinal,
      columnOrdinal,
    ]),
    [
      ['안쪽', 30, 2, 1],
      ['바깥', 20, 2, 1],
    ],
  );
  assert.equal(first.y, 192);
  assert.equal(second.y, first.y + first.height + 2);
  assert.equal(result.captions[1].rectangle.height, second.y + second.height - 150);
  assert.equal(project([]).error, 'MissingNestedGroupCaptionFrame');
  assert.equal(project(members, 1).state, 'unavailable');
});

test('floating group orders ellipse strokes with its sibling rectangles on the reserved page', () => {
  const source = {
    geometry: { treat_as_character: false },
    flow: { text_wrap: 0, z_order: 4 },
  };
  const content = { containers: [{ section: 0, containerNode: 10, source }] };
  const ellipse = {
    section: 0,
    node: 24,
    rootNode: 10,
    pageOrdinal: 1,
    layer: 'front',
    paintPlan: { state: 'planned' },
  };
  const rectangle = {
    pageOrdinal: 1,
    drawing: { section: 0, drawingNode: 30, source: { group_context: { root_anchor: 10 } } },
  };
  const layout = {
    rows: [{ section: 0, pageOrdinal: 1, reservedGroupRoot: 10 }],
    placedEllipses: [ellipse],
  };
  const order = () => groupedPaintOrder(content, layout, { front: [rectangle] }, { front: [] });
  assert.deepEqual(
    order().map(({ kind, item }) => [kind, item]),
    [
      ['ellipse', ellipse],
      ['rectangle', rectangle],
    ],
  );
  const groupedLine = {
    pageOrdinal: 1,
    line: { section: 0, lineNode: 13, anchorNode: 12, groupContext: { rootAnchor: 10 } },
  };
  const standaloneLine = { ...groupedLine, line: { ...groupedLine.line, groupContext: null } };
  const h5Order = groupedPaintOrder(
    { ...content, format: 'hwp5' },
    { ...layout, placedEllipses: [] },
    { front: [rectangle] },
    { front: [] },
    { front: [standaloneLine, groupedLine] },
  );
  assert.deepEqual(
    h5Order.map(({ kind, item }) => [kind, item]),
    [
      ['line', groupedLine],
      ['rectangle', rectangle],
    ],
  );
  layout.rows[0].pageOrdinal = 0;
  assert.deepEqual(order(), []);
});

test('grouped curve text binds independent snapshots and rejects a different text list', () => {
  const item = {
    section: 0,
    curveNode: 41,
    hostParagraph: 4,
    anchorUnit: 2,
    source: { node: 41, text: { node: 53, list_node: 54 } },
  };
  const copied = structuredClone(item);
  assert.equal(sameGroupedCurveTextOwner(item, copied), true);
  copied.source.text.list_node++;
  assert.equal(sameGroupedCurveTextOwner(item, copied), false);
  copied.source.text.list_node--;
  copied.anchorUnit++;
  assert.equal(sameGroupedCurveTextOwner(item, copied), false);
});

test('a painted line selects its group along the segment and refuses ambiguous overlap', () => {
  const line = {
    line: {
      endpoints: [
        [0, 0],
        [750, 750],
      ],
      stroke: { color: 0, width: 75, style: 1 },
    },
    origin: { x: 10, y: 10 },
  };
  const geometry = paintedLineHitGeometry(line);
  assert(geometry);
  const frame = {
    target: { kind: 'drawing', section: 0, drawingNode: 17 },
    lines: [geometry],
    rectangles: [],
    pictures: [],
  };
  const pick = (frames, x, y) =>
    groupAtPaintedChild(frames, { front: [], behind: [] }, [], x, y, 2);
  assert.deepEqual(pick([frame], 15, 15), frame.target);
  assert.equal(pick([frame], 10, 20), null);
  assert.equal(
    pick([frame, { ...frame, target: { ...frame.target, drawingNode: 19 } }], 15, 15),
    null,
  );
});

test('the painted ellipse outline selects its group and the unfilled center does not', () => {
  const ellipse = {
    center: [30, 40],
    u: [12, 0],
    v: [0, 8],
    bounds: { x: 18, y: 32, width: 24, height: 16 },
    paintPlan: { state: 'planned', lineWidth: 2, fill: { state: 'none' } },
  };
  const geometry = paintedEllipseHitGeometry(ellipse);
  assert(geometry);
  const frame = {
    target: { kind: 'drawing', section: 0, drawingNode: 17 },
    ellipses: [geometry],
    lines: [],
    rectangles: [],
    pictures: [],
  };
  const pick = (x, y) => groupAtPaintedChild([frame], { front: [], behind: [] }, [], x, y, 2);
  assert.deepEqual(pick(30, 48), frame.target);
  assert.equal(pick(30, 40), null);
  assert.equal(pick(18, 32), null);
});

test('a hollow cell rectangle whose negative scale reflects its corners inside the declared bounds', () => {
  const paragraph = {
    section: 0,
    paragraph: 1,
    text: '\ufffc',
    tableCell: { tableNode: 4, listNode: 5 },
  };
  const rows = [
    {
      kind: 'text',
      ...paragraph,
      startUnit: 0,
      endUnit: 1,
      pageOrdinal: 0,
      columnOrdinal: 0,
      x: 25,
      y: 30,
      width: 300,
      height: 90,
      textTop: 0,
      textHeight: 90,
      referenceBoxes: { paragraph: { x: 25, y: 30, width: 300, height: 90 } },
    },
  ];
  const source = {
    stroke: { color: 0xff0000, width: 100, style: 1 },
    geometry: {
      width: 3000,
      height: 1500,
      width_relative: 4,
      height_relative: 2,
      treat_as_character: false,
      horizontal_offset: 750,
      vertical_offset: 1500,
    },
    position: { flags: [false, true, false, false], relations: [2, 3, 0, 0] },
    flow: { text_wrap: 3, text_flow: 0, z_order: 3, outside_margins: [0, 0, 0, 0] },
    group_context: null,
    paint: { fill_node: null, shadow_type: 0, shadow: null },
    rendering: {
      matrix: [1, 0, 0, 0, -1.5, 1500],
      matrix_error: null,
      flip: [false, false],
      angle: 0,
      reverse: null,
    },
    rectangle: {
      present: true,
      points: [
        [0, 0],
        [3000, 0],
        [3000, 1000],
        [0, 1000],
      ],
      point_present: [true, true, true, true],
      unknown_children: 0,
    },
    rendering_corners: [
      [0, 1500],
      [3000, 1500],
      [3000, 0.003],
      [0, 0.003],
    ],
    rectangle_ratio: 0,
    rectangle_ratio_invalid: false,
  };
  const layers = (shape) =>
    previewRectangleLayers(
      {
        format: 'hwpx',
        paragraphs: [paragraph],
        rectangles: [
          {
            section: 0,
            drawingNode: 6,
            hostParagraph: 1,
            anchorUnit: 0,
            anchorNode: 6,
            source: shape,
          },
        ],
      },
      { rows },
    );
  const before = structuredClone(source);
  const result = layers(source);
  assert.deepEqual(result.unavailable, []);
  assert.equal(result.front.length, 1);
  assert.deepEqual(result.front[0].rectangle, { x: 35, y: 50, width: 40, height: 20 });
  assert.deepEqual(source, before);
  const line = { ...rows[0], tableNode: 4, listNode: 5 };
  const gap = {
    section: 0,
    paragraph: 1,
    kind: 'gap',
    y: 24,
    height: 6,
    tableNode: 4,
    listNode: 5,
    pageOrdinal: 0,
    columnOrdinal: 0,
  };
  const y = (changed) =>
    previewRectangleLayers(
      {
        format: 'hwpx',
        paragraphs: [{ ...paragraph, paragraphShape: { spacingFormat: 'hwpx' } }],
        rectangles: [
          { section: 0, drawingNode: 6, hostParagraph: 1, anchorUnit: 0, anchorNode: 6, source },
        ],
      },
      { rows: [{ ...gap, ...changed }, line] },
    ).front[0].rectangle.y;
  assert.equal(y({}), 44);
  for (const change of [
    { pageOrdinal: 1 },
    { columnOrdinal: 1 },
    { tableNode: 3 },
    { listNode: 6 },
    { height: 1 },
  ])
    assert.equal(y(change), 50);
  for (const change of [
    (s) => (s.rendering.matrix[1] = 0.01),
    (s) => (s.rendering.matrix[4] = -2),
    (s) => s.rendering_corners[2][0]++,
    (s) => s.geometry.height++,
    (s) => (s.paint.fill_node = 5),
    (s) => (s.rectangle.point_present[3] = false),
    (s) => (s.rendering.matrix_error = 'unknown'),
    (s) => (s.text = {}),
  ]) {
    const s = structuredClone(source);
    change(s);
    assert.equal(layers(s).front.length, 0, String(change));
  }
});
