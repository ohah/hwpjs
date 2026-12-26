import { paintedBareDrawingSolidFill } from '../../web/preview/drawing-solid-fill.mjs';
import { paintedCurveChild } from '../../web/preview/curve-paint.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filledRectangleSelectionFrame,
  outlinedRectangleSelectionFrame,
  objectSelectionRectangle,
  paintObjectSelection,
  paintedBareRectangleOutline,
  pressedInstance,
} from '../../web/preview/object-selection-paint.mjs';
import { objectActivationTarget } from '../../web/preview/object-activation-target.mjs';
import { createDrawingSelectionObservationQuery } from '../../web/preview/drawing-observation.mjs';
import {
  paintedEllipseSelectionFrame,
  paintedLineSelectionFrame,
  paintedGroupedPolygonFrame,
} from '../../web/preview/drawing-stroke-selection.mjs';
const chart = { kind: 'chart', section: 0, wrapper: 3 },
  drawing = { kind: 'drawing', section: 0, drawingNode: 4 };
const rect = { x: 10, y: 20, width: 100, height: 50 },
  source = {
    drawing_node: 4,
    paragraph: 1,
    anchor_unit: 0,
    transform_identity: true,
    rendering: { angle: 0 },
    group_context: null,
  };
test('an object that a header shows on several pages is selected on the pressed page', () => {
  const pages = [20, 1020].map((y) => ({ ...rect, y }));
  assert.equal(pressedInstance(pages), null);
  assert.equal(pressedInstance(pages, { x: 15, y: 1022 }), pages[1]);
  assert.equal(pressedInstance([pages[0]], { x: 15, y: 1022 }), pages[0]);
  assert.equal(pressedInstance([], { x: 15, y: 1022 }), null);
});

test('selection border uses a unique successful current chart paint, excluding provisional preview and ambiguous owners', () => {
  const content = { chartTargets: [{ section: 0, wrapper: 3 }] },
    item = { ...rect, target: chart };
  assert.equal(objectSelectionRectangle(chart, content, [item], []), item);
  assert.equal(
    objectSelectionRectangle(chart, content, [{ ...item, provisional: true }], []),
    null,
  );
  assert.equal(objectSelectionRectangle(chart, content, [], []), null);
  assert.equal(objectSelectionRectangle(chart, content, [item, { ...item, x: 11 }], []), null);
  assert.equal(
    objectSelectionRectangle(
      chart,
      { chartTargets: [...content.chartTargets, ...content.chartTargets] },
      [item],
      [],
    ),
    null,
  );
});
test('drawing paint witness must match current Native source identity; rotation/group/malformed frames refuse decoration', () => {
  const content = {
      format: 'hwpx',
      drawings: [{ section: 0, drawingNode: 4, hostParagraph: 0, anchorUnit: 0, source }],
    },
    frames = [{ source, rectangle: rect }];
  assert.equal(objectSelectionRectangle(drawing, content, [], frames), rect);
  assert.equal(
    objectSelectionRectangle(drawing, content, [], [{ source: { ...source }, rectangle: rect }]),
    null,
  );
  for (const s of [
    { ...source, transform_identity: false },
    { ...source, rendering: { angle: 1 } },
    { ...source, group_context: {} },
  ])
    assert.equal(
      objectSelectionRectangle(
        drawing,
        {
          format: 'hwpx',
          drawings: [{ section: 0, drawingNode: 4, hostParagraph: 0, anchorUnit: 0, source: s }],
        },
        [],
        [{ source: s, rectangle: rect }],
      ),
      null,
    );
  assert.equal(
    objectSelectionRectangle(
      drawing,
      content,
      [],
      [{ source, rectangle: { ...rect, width: NaN } }],
    ),
    null,
  );
});
test('visible selected-object border draws in document scroll coordinates and restores Canvas state', () => {
  const calls = [],
    ctx = {
      save: () => calls.push('save'),
      restore: () => calls.push('restore'),
      setLineDash: (a) => calls.push(a),
      strokeRect: (...a) => calls.push(a),
    };
  assert.equal(paintObjectSelection(ctx, rect, 7), true);
  assert.deepEqual(calls, ['save', [4, 2], [10, 13, 100, 50], 'restore']);
});

function chartFixture() {
  const geometry = {
    width: 1500,
    height: 1500,
    width_relative: 4,
    height_relative: 2,
    treat_as_character: false,
    horizontal_offset: 7500,
    vertical_offset: 0,
  };
  const position = { flags: [false, true, false, false], relations: [2, 2, 0, 0] };
  const scalar = (value) => ({ value: { kind: 'finite', value } });
  const display = {
    pair: { section_ordinal: 0, wrapper_node: 9 },
    host: { wrapper_node: 9, geometry: { ...geometry }, position: structuredClone(position) },
    plots: [{ node: 1, kind: 'barChart', series_nodes: [2] }],
    plot_settings: [{ direction: { value: 'col' }, grouping: { value: 'clustered' } }],
    axes: [
      { node: 20, kind: 'valAx', scaling: { minimum: scalar(-10), maximum: scalar(10) } },
      { node: 30, kind: 'catAx', scaling: null },
    ],
    axis_links: [
      { plot_node: 1, target: { status: 'resolved', node: 20 } },
      { plot_node: 1, target: { status: 'resolved', node: 30 } },
    ],
    points: [
      { index: 0, value: '-10', kind: 'numeric_literal', cache_node: 3 },
      { index: 1, value: '10', kind: 'numeric_literal', cache_node: 3 },
    ],
    bindings: [
      { series_node: 2, plot_node: 1, role: 'value' },
      { series_node: 2, plot_node: 1, role: 'value' },
    ],
    series_text: [],
    rich_text: [],
  };
  const content = {
    format: 'hwpx',
    limited: false,
    chartDisplayAvailable: true,
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc본문😀' }],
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
        width: 15000,
        height: 22500,
        orientation: 'widely',
        gutter_type: 'left_only',
        duplicate_margins: 0,
        margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
      },
    ],
    chartTargets: [{ section: 0, wrapper: 9, paragraph: 0, anchorUnit: 0, error_name: null }],
    oles: [
      {
        section: 0,
        oleNode: 8,
        chartWrapper: 9,
        paragraph: 0,
        anchorUnit: 0,
        state: 'located',
        error: null,
        sourceError: null,
        representation: 'chart-alternative',
        source: {
          geometry,
          position,
          transform_identity: true,
          flow: { text_wrap: 0, text_flow: 2, z_order: 0, outside_margins: [0, 0, 0, 0] },
        },
      },
    ],
  };
  return {
    content,
    display,
    read: () => ({ value: display }),
    measure: (text) => ({ width: text.length * 8, height: 20 }),
  };
}

test('actual renderer completes chart selection border before confirmation and retires it on source/clear; no provisional data authority', async (t) => {
  const { createRenderer } = await import('../../web/preview/renderer.mjs');
  const frames = [],
    strokes = [],
    ctx = new Proxy(
      {
        measureText: (text) => ({
          width: text.length * 8,
          actualBoundingBoxAscent: 10,
          actualBoundingBoxDescent: 2,
        }),
        strokeRect(...r) {
          strokes.push({ r, color: this.strokeStyle });
        },
      },
      { get: (o, k) => o[k] ?? (() => {}) },
    );
  const canvas = { width: 800, height: 600, style: {}, dataset: {}, getContext: () => ctx },
    viewport = Object.assign(new EventTarget(), {
      clientWidth: 800,
      clientHeight: 600,
      scrollTop: 0,
      scrollLeft: 0,
    });
  const renderer = createRenderer(canvas, viewport, { style: {} }, () => {}, {
    requestFrame: (f) => (frames.push(f), frames.length),
    cancelFrame() {},
    ResizeObserver: class {
      observe() {}
      disconnect() {}
    },
    setInterval: () => 1,
    clearInterval() {},
  });
  t.after(() => renderer.close());
  const paint = () => {
    let n = 0;
    while (frames.length) {
      assert(++n < 30);
      frames.shift()();
    }
  };
  const f = chartFixture(),
    target = { kind: 'chart', section: 0, wrapper: 9 };
  f.display.kind = 'chart_display';
  for (const geometry of [f.display.host.geometry, f.content.oles[0].source.geometry])
    Object.assign(geometry, { width: 30000, height: 15000 });
  Object.assign(f.content.pageSettings[0], { width: 60000, height: 60000 });
  renderer.chartReader(() => f.display);
  renderer.show(f.content, { resourceDocument: 'd:1', resourceEpoch: 'd:1:0' });
  paint();
  await new Promise((r) => setImmediate(r));
  paint();
  assert.equal(renderer.chartPreviews().length, 1);
  const item = renderer.chartPreviews()[0];
  assert.deepEqual(
    renderer.paintedFrame().objectIntentAtLogicalPoint(item.x + 1, item.y + 1),
    target,
  );
  renderer.selectObject(target);
  assert.equal(renderer.isObjectSelectionPainted(target), false);
  paint();
  assert.equal(renderer.isObjectSelectionPainted(target), true);
  assert(strokes.some((s) => s.color === '#145b96' && s.r[0] === item.x && s.r[2] === item.width));
  renderer.selectObject(null);
  assert.equal(renderer.isObjectSelectionPainted(target), false);
  paint();
  assert.equal(renderer.paintedFrame().objectSelection, null);
  renderer.selectObject(target);
  paint();
  assert.equal(renderer.isObjectSelectionPainted(target), true);
  renderer.show(structuredClone(f.content), { resourceDocument: 'd:1', resourceEpoch: 'd:1:0' });
  paint();
  assert.equal(renderer.isObjectSelectionPainted(target), false);
  renderer.clear();
  paint();
  assert.equal(renderer.paintedFrame().objectSelection, null);
});

test('H5 border decoration consumes common query and exact painted-source identity; no inferred transform flag or stale owner', async () => {
  const { readFileSync } = await import('node:fs');
  const content = JSON.parse(
    readFileSync(new URL('./fixtures/textbox-h5-public-observation.json', import.meta.url), 'utf8'),
  );
  const row = content.drawings[0],
    target = { kind: 'drawing', section: row.section, drawingNode: row.drawingNode };
  assert.equal(row.source.transform_identity, undefined);
  assert.equal(
    objectSelectionRectangle(target, content, [], [{ source: row.source, rectangle: rect }]),
    rect,
  );
  assert.equal(
    objectSelectionRectangle(
      target,
      content,
      [],
      [{ source: structuredClone(row.source), rectangle: rect }],
    ),
    null,
  );
  content.hwp5DrawingComponents[0].rotation_angle = undefined;
  assert.equal(
    objectSelectionRectangle(target, content, [], [{ source: row.source, rectangle: rect }]),
    null,
  );
});

test('a completed standalone HWPX fill-only rectangle witnesses its existing border hit and selection paint', () => {
  const row = {
    section: 0,
    drawingNode: 4,
    anchorNode: 4,
    hostParagraph: 0,
    anchorUnit: 0,
    source: {
      transform_identity: true,
      rendering: { angle: 0 },
      group_context: null,
      stroke: { style: 0 },
      flow: { text_wrap: 3 },
    },
  };
  const content = {
    format: 'hwpx',
    drawings: [],
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }],
    rectangles: [row],
  };
  const item = { drawing: row, rectangle: rect };
  const frame = filledRectangleSelectionFrame(item, true, 'hwpx');
  const scene = { content, layout: { placedDrawings: [] }, filledRectangles: [frame] };
  assert.deepEqual(objectActivationTarget(scene, 12, 23), drawing);
  assert.equal(
    objectActivationTarget({ ...scene, content: { ...content, paragraphs: [] } }, 12, 23),
    null,
  );
  assert.equal(objectActivationTarget(scene, 50, 40), null);
  assert.equal(objectSelectionRectangle(drawing, content, [], [frame]), rect);
  assert.equal(objectSelectionRectangle(drawing, content, [], []), null);
  assert.equal(filledRectangleSelectionFrame(item, false, 'hwpx'), null);
  assert.equal(filledRectangleSelectionFrame(item, true, 'hwp5'), null);
  const h5Row = { ...row, anchorNode: undefined, controlNode: 3 };
  assert.deepEqual(filledRectangleSelectionFrame({ ...item, drawing: h5Row }, true, 'hwp5'), {
    source: h5Row.source,
    rectangle: rect,
    drawing: h5Row,
  });
  assert.equal(
    filledRectangleSelectionFrame({ ...item, drawing: { ...row, anchorNode: 3 } }, true, 'hwpx'),
    null,
  );
  assert.equal(
    objectActivationTarget({ ...scene, content: { ...content, rectangles: [row, row] } }, 12, 23),
    null,
  );
});

test('only exact painted HWPX foreground strokes hit standalone line and full ellipse owners', () => {
  const line = {
    section: 0,
    lineNode: 10,
    anchorNode: 10,
    paragraph: 0,
    anchorUnit: 0,
    state: 'located',
    groupContext: null,
    stroke: { color: 0, width: 33, style: 1 },
    endpoints: [
      [0, 0],
      [7500, 7500],
    ],
    placement: { flow: { textWrap: 3 } },
  };
  const ellipse = {
    section: 0,
    source: {
      node: 11,
      sourceOnly: true,
      owner: { paragraph: 1, anchor_node: 11, anchor_unit: 1 },
      common: { group_context: null, flow: { text_wrap: 3 } },
      geometry: { has_arc_properties: '0', arc_type: 'NORMAL' },
    },
  };
  const content = {
    format: 'hwpx',
    drawings: [],
    rectangles: [],
    lines: [line],
    ellipses: [ellipse],
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc\ufffc' }],
  };
  const lookup = createDrawingSelectionObservationQuery(content);
  const lineFrame = paintedLineSelectionFrame(
    { line, origin: { x: 0, y: 0 } },
    lookup.get(0, 10).row,
  );
  const ellipseFrame = paintedEllipseSelectionFrame(
    {
      node: 11,
      paragraph: 0,
      anchorUnit: 1,
      center: [200, 50],
      u: [50, 0],
      v: [0, 30],
      bounds: { x: 150, y: 20, width: 100, height: 60 },
      paintPlan: { state: 'planned', fill: { state: 'solid' }, strokeEnabled: false },
    },
    lookup.get(0, 11).row,
  );
  assert.ok(lineFrame);
  assert.ok(ellipseFrame);
  const scene = { content, layout: {}, strokeFrames: [lineFrame, ellipseFrame] };
  assert.deepEqual(objectActivationTarget(scene, 50, 50), {
    kind: 'drawing',
    section: 0,
    drawingNode: 10,
  });
  assert.equal(objectActivationTarget(scene, 50, 80), null);
  assert.deepEqual(objectActivationTarget(scene, 249, 50), {
    kind: 'drawing',
    section: 0,
    drawingNode: 11,
  });
  assert.equal(objectActivationTarget(scene, 200, 50), null);
  assert.equal(objectActivationTarget(scene, 150, 20), null);
  assert.equal(objectActivationTarget({ ...scene, strokeFrames: [] }, 50, 50), null);
  assert.equal(
    objectActivationTarget({ ...scene, content: { ...content, lines: [line, line] } }, 50, 50),
    null,
  );
  assert.equal(
    objectActivationTarget(
      {
        ...scene,
        content: {
          ...content,
          ellipses: [
            {
              ...ellipse,
              source: {
                ...ellipse.source,
                geometry: { has_arc_properties: '1', arc_type: 'NORMAL' },
              },
            },
          ],
        },
      },
      249,
      50,
    ),
    null,
  );
  const lineTarget = { kind: 'drawing', section: 0, drawingNode: 10 };
  assert.equal(objectSelectionRectangle(lineTarget, content, [], [lineFrame]), lineFrame.rectangle);
  assert.equal(objectSelectionRectangle(lineTarget, content, [], []), null);
});

test('HWP5 painted line selects the owning component, not its physical endpoint leaf', () => {
  const line = {
    section: 0,
    lineNode: 14,
    anchorNode: 13,
    paragraph: 0,
    anchorUnit: 0,
    state: 'located',
    rawSource: { line_node: 14, component_node: 13, owner_node: 12 },
    stroke: { color: 0, width: 33, style: 1 },
    endpoints: [
      [0, 0],
      [7500, 7500],
    ],
    placement: { flow: { textWrap: 3 } },
  };
  const root = {
    section: 0,
    controlNode: 12,
    componentNode: 13,
    hostParagraph: 0,
    anchorUnit: 0,
    source: { kind_id: 0x246c696e },
  };
  const content = {
    format: 'hwp5',
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }],
    lines: [line],
    hwp5Drawings: [root],
  };
  const lookup = createDrawingSelectionObservationQuery(content);
  assert.equal(lookup.get(0, 14), null);
  const frame = paintedLineSelectionFrame({ line, origin: { x: 0, y: 0 } }, lookup.get(0, 13).row);
  const scene = { content, layout: {}, strokeFrames: [frame] };
  assert.deepEqual(objectActivationTarget(scene, 50, 50), {
    kind: 'drawing',
    section: 0,
    drawingNode: 13,
  });
  assert.equal(objectActivationTarget(scene, 50, 80), null);
  for (const altered of [
    { ...content, hwp5Drawings: [root, root] },
    { ...content, lines: [{ ...line, rawSource: { ...line.rawSource, owner_node: 7 } }] },
    { ...content, lines: [{ ...line, groupContext: { parentContainer: 12 } }] },
  ])
    assert.equal(objectActivationTarget({ ...scene, content: altered }, 50, 50), null);
});

test('only a completed outline exposes a direct HWPX rectangle border', () => {
  const outlined = {
    ...source,
    stroke: { style: 3 },
    flow: { text_wrap: 3 },
  };
  const row = {
    section: 0,
    drawingNode: 4,
    hostParagraph: 0,
    anchorUnit: 0,
    anchorNode: 4,
    source: outlined,
  };
  const item = { drawing: row, rectangle: rect };
  const content = {
    format: 'hwpx',
    drawings: [],
    rectangles: [row],
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }],
  };
  const frame = outlinedRectangleSelectionFrame(item, true, 'hwpx');
  assert.ok(frame);
  assert.equal(outlinedRectangleSelectionFrame(item, false, 'hwpx'), null);
  assert.equal(outlinedRectangleSelectionFrame(item, true, 'hwp5'), null);
  const scene = { content, layout: {}, filledRectangles: [frame] };
  assert.deepEqual(objectActivationTarget(scene, 11, 22), drawing);
  assert.equal(objectActivationTarget(scene, 50, 40), null);
  assert.equal(objectActivationTarget({ ...scene, filledRectangles: [] }, 11, 22), null);
  assert.equal(objectSelectionRectangle(drawing, content, [], [frame]), rect);
});

test('HWP5 grouped closed polygon certifies the painted path and has no rectangle fallback', () => {
  const source = {
    hwp5Polygon: true,
    polygon_closed: true,
    group_context: { root_anchor: 13, parent_container: 13 },
    stroke: { width: 50 },
    rendering_polygon: [
      [0, 0],
      [7500, 0],
      [0, 7500],
      [0, 0],
    ],
  };
  const item = {
    drawing: { drawingNode: 14, section: 0, source },
    origin: { x: 0, y: 0 },
    rectangle: { x: 0, y: 0, width: 100, height: 100 },
    pageOrdinal: 0,
  };
  const frame = paintedGroupedPolygonFrame(item, true, true);
  assert.equal(frame.hit(55, 45, 3), true);
  assert.equal(frame.hit(95, 95, 3), false);
  assert.equal(frame.hit(20, 20, 3), false);
  assert.equal(paintedGroupedPolygonFrame(item, false, false), null);
});

test('HWP5 and HWPX grouped open polygons require successful outline and only hits authored segments', () => {
  const source = {
    hwp5Polygon: true,
    polygon_closed: false,
    group_context: { root_anchor: 13, parent_container: 13 },
    stroke: { width: 50 },
    rendering_polygon: [
      [0, 0],
      [7500, 0],
      [7500, 7500],
    ],
  };
  const item = {
    drawing: { drawingNode: 14, section: 0, source },
    origin: { x: 0, y: 0 },
    rectangle: { x: 0, y: 0, width: 100, height: 100 },
    pageOrdinal: 0,
  };
  for (const format of ['hwp5Polygon', 'hwpxPolygon']) {
    const candidate = {
      ...item,
      drawing: { ...item.drawing, source: { ...source, hwp5Polygon: false, [format]: true } },
    };
    assert.equal(paintedGroupedPolygonFrame(candidate, true, false), null);
    assert.equal(paintedGroupedPolygonFrame(candidate, false, false), null);
    for (const filled of [false, true]) {
      const frame = paintedGroupedPolygonFrame(candidate, filled, true);
      assert.equal(frame.hit(50, 0, 3), true);
      assert.equal(frame.hit(100, 65, 3), true);
      assert.equal(frame.hit(50, 50, 3), false);
      assert.equal(frame.hit(0, 60, 3), false);
    }
  }
});

test('grouped curve hit delegates the painted cubic and exact fill/stroke policy to Canvas', () => {
  const operations = [];
  const outer = { width: 18, dash: [2] };
  let builds = 0;
  class Path {
    constructor() {
      builds++;
      this.commands = [];
    }
    moveTo(...args) {
      this.commands.push(['moveTo', ...args]);
    }
    bezierCurveTo(...args) {
      this.commands.push(['bezierCurveTo', ...args]);
    }
  }
  const ctx = {
    lineWidth: outer.width,
    save() {
      operations.push('save');
    },
    setTransform(...matrix) {
      operations.push(matrix);
    },
    setLineDash(dash) {
      operations.push(dash);
    },
    restore() {
      operations.push('restore');
      this.lineWidth = outer.width;
    },
    isPointInPath() {
      throw Error('Unpainted fill');
    },
    isPointInStroke(path, x, y) {
      assert.deepEqual(path.commands, [
        ['moveTo', 0, 0],
        ['bezierCurveTo', 0, 100, 100, 100, 100, 0],
      ]);
      assert.equal(this.lineWidth, 12);
      assert.equal(this.lineCap, 'butt');
      assert.equal(this.lineJoin, 'miter');
      return x === 50 && y === 75;
    },
  };
  const item = {
    paintPlan: {
      fill: { state: 'none' },
      strokeEnabled: true,
      strokeColor: '#123456',
      dash: [8, 4],
      lineWidth: 2,
    },
    commands: [
      { kind: 'moveTo', x: 0, y: 0 },
      { kind: 'bezierCurveTo', cp1x: 0, cp1y: 100, cp2x: 100, cp2y: 100, x: 100, y: 0 },
    ],
  };
  const frame = paintedCurveChild(ctx, item, Path);
  assert.equal(frame.hit(50, 75, 5), true);
  assert.equal(frame.hit(50, 25, 5), false);
  assert.equal(builds, 1);
  assert.equal(ctx.lineWidth, outer.width);
  assert.deepEqual(operations, [
    'save',
    [1, 0, 0, 1, 0, 0],
    [8, 4],
    'restore',
    'save',
    [1, 0, 0, 1, 0, 0],
    [8, 4],
    'restore',
  ]);
  assert.equal(
    paintedCurveChild(
      ctx,
      { ...item, paintPlan: { ...item.paintPlan, strokeEnabled: false } },
      Path,
    ),
    null,
  );
});

test('bare solid fill requires one current completed fill frame and rejects every other owner/brush', () => {
  const target = { kind: 'drawing', section: 0, drawingNode: 31 };
  const source = { group_context: null, stroke: { style: 0 }, paint: { fill_node: 42 } };
  const row = { section: 0, drawingNode: 31, anchorNode: 31, source };
  const brush = {
    element_index: 42,
    parent_element_index: 31,
    part_kind: 'section',
    section_ordinal: 0,
    direct_children: 1,
    other_attributes: 0,
  };
  const node = {
    brush_index: 0,
    kind: 'win_brush',
    direct_children: 0,
    other_attributes: 0,
    unknown_enums: 0,
    raw: ['#FFCC66', '#000000', null, '0'],
  };
  const content = {
    format: 'hwpx',
    rectangles: [row],
    drawings: [],
    fillBrushReports: [{ section: 0, report: { brushes: [brush], nodes: [node] } }],
  };
  const frame = { drawing: row, source, solidFillColor: '#FFCC66' };
  assert.deepEqual(paintedBareDrawingSolidFill(content, [frame], target), {
    state: 'solid',
    color: '#FFCC66',
  });
  assert.equal(paintedBareDrawingSolidFill(content, [], target), null);
  assert.equal(paintedBareDrawingSolidFill(content, [frame, frame], target), null);
  assert.equal(
    paintedBareDrawingSolidFill(content, [{ ...frame, source: { ...source } }], target),
    null,
  );
  assert.equal(paintedBareDrawingSolidFill({ ...content, format: 'hwp5' }, [frame], target), null);
  assert.equal(paintedBareDrawingSolidFill({ ...content, drawings: [row] }, [frame], target), null);
  assert.equal(
    paintedBareDrawingSolidFill({ ...content, rectangles: [row, row] }, [frame], target),
    null,
  );
  source.stroke.style = 1;
  assert.equal(paintedBareDrawingSolidFill(content, [frame], target), null);
  source.stroke.style = 0;
  for (const [kind, hatch, alpha] of [
    ['gradation', null, '0'],
    ['win_brush', 'CROSS', '0'],
    ['win_brush', null, '12'],
  ]) {
    node.kind = kind;
    node.raw[2] = hatch;
    node.raw[3] = alpha;
    assert.equal(paintedBareDrawingSolidFill(content, [frame], target), null);
  }
});

test('H5 fill receipt maps exact source component and uncaptioned bare root', () => {
  const target = { kind: 'drawing', section: 0, drawingNode: 13 };
  const source = {
    text: null,
    caption: null,
    group_context: null,
    stroke: { style: 0 },
    flow: { text_wrap: 3 },
  };
  const fill = { state: 'solid', color: '#66ccff' };
  const row = { section: 0, drawingNode: 13, controlNode: 12, source, fillPlan: fill };
  const root = { section: 0, componentNode: 13, controlNode: 12, source: { kind_id: 0x24726563 } };
  const frame = filledRectangleSelectionFrame(
    { drawing: row, rectangle: rect, fill },
    true,
    'hwp5',
  );
  const content = { format: 'hwp5', drawings: [row], hwp5Drawings: [root] };
  assert.equal(paintedBareDrawingSolidFill(content, [frame], target), fill);
  assert.equal(
    paintedBareDrawingSolidFill(content, [{ ...frame, solidFillColor: '#ffcc66' }], target),
    null,
  );
  assert.equal(
    paintedBareDrawingSolidFill(
      { ...content, hwp5Drawings: [{ ...root, controlNode: 99 }] },
      [frame],
      target,
    ),
    null,
  );
  source.text = {};
  assert.equal(paintedBareDrawingSolidFill(content, [frame], target), null);
});

test('only exact completed bare-rectangle outlines admit color in either source format', () => {
  for (const format of ['hwpx', 'hwp5']) {
    const target = { kind: 'drawing', section: 0, drawingNode: 9 };
    const source = {
      rectangle: {
        points: [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      },
      group_context: null,
      flow: { text_wrap: 3 },
      stroke: { width: 33, style: 4 },
      text: null,
      caption: null,
    };
    const row = { section: 0, drawingNode: 9, anchorNode: 9, controlNode: 8, source };
    const content =
      format === 'hwpx'
        ? { format, drawings: [], rectangles: [row] }
        : {
            format,
            drawings: [row],
            hwp5Drawings: [
              { section: 0, componentNode: 9, controlNode: 8, source: { kind_id: 0x24726563 } },
            ],
          };
    const outline = { source, rectangle: rect };
    assert.equal(paintedBareRectangleOutline(content, [outline, outline], target), true);
    assert.equal(paintedBareRectangleOutline(content, [], target), false);
    assert.equal(
      paintedBareRectangleOutline(content, [{ ...outline, source: { ...source } }], target),
      false,
    );
    assert.equal(
      paintedBareRectangleOutline(
        content,
        [outline, { source, rectangle: { ...rect, x: rect.x + 1 } }],
        target,
      ),
      false,
    );
    source.stroke.style = 0;
    assert.equal(paintedBareRectangleOutline(content, [outline], target), false);
    source.stroke.style = 4;
    source.group_context = {};
    assert.equal(paintedBareRectangleOutline(content, [outline], target), false);
    source.group_context = null;
    if (format === 'hwpx') content.drawings.push(row);
    else source.text = {};
    assert.equal(paintedBareRectangleOutline(content, [outline], target), false);
  }
});
