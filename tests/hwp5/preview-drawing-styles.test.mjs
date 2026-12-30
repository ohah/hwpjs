import assert from 'node:assert/strict';
import test from 'node:test';
import { pairedSquareLine } from '../../web/preview/hwp5-square-line.mjs';
import { attachHwp5Ellipses } from '../../web/preview/hwp5-ellipse-content.mjs';
import { attachHwp5DrawingStyles } from '../../web/preview/hwp5-drawing-style-content.mjs';
import { hwp5DrawingPaintPlan } from '../../web/preview/hwp5-drawing-paint-plan.mjs';

const source = {
  component_node: 3,
  owner_node: 2,
  border: { color: 0, width: 33, attributes: { raw: 0x41 }, outline: 0 },
  fill_flags: 0,
  fill_known: true,
  pattern: null,
  gradient_colors: null,
  gradient: null,
  image: null,
  additional_bytes: 0,
  alpha: { pattern: null, gradient: null, image: null },
  shadow: { kind: 0, color: 0, offset_x: 0, offset_y: 0 },
  metadata: { instance_id: 5, reserved: 0, shadow_alpha: 0 },
  extra_bytes: 0,
};
const preliminary = { ...source, alpha: null, shadow: null, metadata: null, extra_bytes: 22 };
const assemble = (first, second, version = 0x05000204) => {
  const seen = [];
  const content = {
    hwp5Drawings: [{ section: 0 }],
    hwp5DrawingMatrices: [{ section: 0, kind: 'translation', component_node: 3, owner_node: 2 }],
  };
  const editor = {
    fileVersion: () => version,
    drawingStyleSources(section, { tail }) {
      seen.push(tail);
      return [tail === 'fill_only' ? first : second];
    },
  };
  attachHwp5DrawingStyles(editor, content);
  return { ...content, seen };
};
test('the observed older style requires a complete second reading with the same owner', () => {
  const ok = assemble(preliminary, source);
  assert.deepEqual(ok.seen, ['fill_only', 'alpha_shadow_metadata']);
  assert.deepEqual(ok.hwp5DrawingStyleErrors, []);
  assert.equal(ok.hwp5DrawingStyles[0].metadata.instance_id, 5);
  assert.equal(hwp5DrawingPaintPlan(ok.hwp5DrawingStyles[0]).state, 'planned');
  for (const v of [
    { ...source, owner_node: 1 },
    { ...source, extra_bytes: 1 },
    { ...source, metadata: { ...source.metadata, reserved: 1 } },
  ]) {
    const bad = assemble(preliminary, v);
    assert.equal(bad.hwp5DrawingStyles.length, 0);
    assert.equal(bad.hwp5DrawingStyleErrors.length, 1);
  }
  assert.deepEqual(assemble(preliminary, source, 0x05000107).seen, ['fill_only']);
  for (const n of [0, 1, 21, 23]) {
    const prev = assemble({ ...preliminary, extra_bytes: n }, source);
    assert.deepEqual(prev.seen, ['fill_only']);
    assert.equal(
      hwp5DrawingPaintPlan(prev.hwp5DrawingStyles[0]).state,
      n ? 'unavailable' : 'planned',
    );
  }
});
test('a stored end arrow cannot turn on an absent border', () => {
  const paint = (raw) =>
    hwp5DrawingPaintPlan({ ...source, border: { ...source.border, attributes: { raw } } });
  const blank = paint(0xc0010040);
  assert.equal(blank.state, 'planned');
  assert.equal(blank.stroke.style, 0);
  for (const raw of [0xc0010041, 0xc0020040, 0xc0000440])
    assert.equal(paint(raw).error, 'UnsupportedHwp5DrawingStroke');
});

test('solid fill ignores an absent hatch color only where no hatch can be painted', () => {
  const pattern = { kind: -1, background: 0x3456ab, foreground: 0xffffffff };
  const paint = (fields) =>
    hwp5DrawingPaintPlan({
      ...source,
      fill_flags: 1,
      pattern: { ...pattern, ...fields },
      alpha: { ...source.alpha, pattern: 0 },
    });
  assert.deepEqual(paint({}).fill, { state: 'solid', color: '#ab5634' });
  for (const bad of [{ kind: 0 }, { foreground: 0x01000000 }, { background: 0xffffffff }])
    assert.equal(paint(bad).error, 'UnsupportedHwp5DrawingFillColor');
});

test('only a rectangle with its owner and corners can disregard open endpoint arrows', () => {
  const draw = (raw, kind_id = 0x24726563, owner_node = 2, withCorners = true) => {
    const row = { ...source, border: { ...source.border, attributes: { raw } } };
    const content = {
      hwp5Drawings: [{ section: 0 }],
      hwp5DrawingMatrices: [{ section: 0, kind: 'translation', component_node: 3, owner_node: 2 }],
      hwp5DrawingComponents: [{ section: 0, component_node: 3, owner_node, kind_id }],
      hwp5DrawingCorners: withCorners ? [{ section: 0, component_node: 3 }] : [],
    };
    attachHwp5DrawingStyles(
      { fileVersion: () => 0x05010001, drawingStyleSources: () => [row] },
      content,
    );
    assert.equal(content.hwp5DrawingStyles[0].border.attributes.raw, raw);
    return hwp5DrawingPaintPlan(content.hwp5DrawingStyles[0]);
  };
  assert.equal(draw(0xc0010041).stroke.style, 1);
  assert.equal(draw(0xc1030040).stroke.style, 0);
  for (const bad of [
    draw(0xc0090041),
    draw(0xc0010041, 0x24706f6c),
    draw(0xc0010041, 0x24726563, 1),
    draw(0xc0010041, 0x24726563, 2, false),
  ])
    assert.equal(bad.error, 'UnsupportedHwp5DrawingStroke');
});

test('an absent outline leaves the fill intact when its own alpha is 255', () => {
  const draw = (raw, reserved = 255, fileVersion = 0x05010001) =>
    hwp5DrawingPaintPlan({
      ...source,
      fileVersion,
      tailLayout: 'alpha_shadow_metadata',
      borderLayout: 'observed13',
      metadata: { ...source.metadata, reserved },
      border: { ...source.border, attributes: { raw } },
      fill_flags: 1,
      pattern: { kind: -1, background: 0x00ff00, foreground: 0 },
      alpha: { ...source.alpha, pattern: 0 },
    });
  assert.deepEqual(draw(0xd1000040).fill, { state: 'solid', color: '#00ff00' });
  for (const bad of [draw(0xd1000041), draw(0xd1000040, 1), draw(0xd1000040, 255, 0x05000300)])
    assert.equal(bad.error, 'UnsupportedHwp5DrawingPaintTail');
});

test('only closed polygons can draw a zero-width solid line with a round cap', () => {
  const style = {
    ...source,
    closedPolygon: true,
    border: { ...source.border, width: 0, attributes: { raw: 0xc0000001 } },
  };
  const before = structuredClone(style);
  for (const raw of [1, 0xc0000001, 65]) {
    const plan = hwp5DrawingPaintPlan({
      ...style,
      border: { ...style.border, attributes: { raw } },
    });
    assert.equal(plan.state, 'planned');
    assert.deepEqual(plan.stroke, { style: 1, width: 0, color: 0 });
  }
  for (const patch of [
    { closedPolygon: false },
    { closedPolygon: undefined, closedRectangle: true },
    ...[
      { width: -1 },
      { color: 0xffffffff },
      { outline: 1 },
      ...[0x81, 2, 0x401, 0x10001].map((raw) => ({ attributes: { raw } })),
    ].map((x) => ({ border: { ...style.border, ...x } })),
  ]) {
    assert.equal(
      hwp5DrawingPaintPlan({ ...style, ...patch }).error,
      'UnsupportedHwp5DrawingStroke',
    );
  }
  assert.deepEqual(style, before);
});

function ellipsePlan(style) {
  const kind = 0x24656c6c;
  const root = {
    section: 0,
    controlNode: 2,
    componentNode: 3,
    hostParagraph: 0,
    anchorUnit: 0,
    anchor: { control_node: 2, component_node: 3, paragraph: 0, current_unit: 0, source_unit: 0 },
    source: {
      control_node: 2,
      component_node: 3,
      paragraph_node: 1,
      kind_id: kind,
      flags: 0x042a2211,
      offset_x: 0,
      offset_y: 0,
      width: 920,
      height: 920,
      instance_id: 5,
      z_order: 1,
      outer_margins: [0, 0, 0, 0],
      prevent_page_break: 0,
      description_bytes: 0,
      object_extra_bytes: 0,
      component_offset_x: 0,
      component_offset_y: 0,
      original_width: 920,
      original_height: 920,
      current_width: 920,
      current_height: 920,
      component_attributes: 0,
      rotation_angle: 0,
      matrix_pairs: 1,
      component_extra_bytes: 74,
    },
  };
  const model = {
    paragraphs: [
      {
        section: 0,
        paragraph: 0,
        text: '\ufffc',
        sourceOffsets: [
          { at: 0, source: 0 },
          { at: 1, source: 8 },
        ],
      },
    ],
    currentParagraphFlows: [
      { section: 0, paragraph: 0, source_node: 1, host: 'body', top_level: true },
    ],
    hwp5Drawings: [root],
    hwp5DrawingComponents: [
      {
        section: 0,
        component_node: 3,
        owner_node: 2,
        kind_id: kind,
        second_id: kind,
        group_count: 0,
      },
    ],
    hwp5DrawingStyles: [{ ...style, section: 0 }],
  };
  const editor = {
    drawingEllipsePoints: () => [
      {
        component_node: 3,
        owner_node: 2,
        ellipse_node: 4,
        points: [
          [460, 460],
          [920, 460],
          [460, 920],
        ],
      },
    ],
  };
  attachHwp5Ellipses(editor, model);
  return model.ellipses[0]?.source.hwp5.paintPlan;
}

test('a radial ellipse keeps the gradient when a plain base color accompanies it', () => {
  const gradient = {
    kind: 2,
    angle: 0,
    center_x: 38,
    center_y: 30,
    blur: 100,
    blur_center: 50,
    colors: [0xffffff, 0x80ff00],
    positions: [],
  };
  const plain = {
    ...source,
    border: { ...source.border, attributes: { raw: 0xc0000040 } },
    fill_flags: 4,
    gradient,
    gradient_colors: 2,
    additional_bytes: 1,
    alpha: { ...source.alpha, gradient: 0 },
  };
  const both = {
    ...plain,
    fill_flags: 5,
    pattern: { background: 0xffffff, foreground: 0, kind: -1 },
    alpha: { ...plain.alpha, pattern: 0 },
  };
  const original = structuredClone(both);
  const paint = ellipsePlan(both);
  assert.equal(paint?.fill.state, 'center_gradient');
  assert.deepEqual(paint.fill.center, [0.38, 0.3]);
  assert.equal(paint.fill.stops[0].color, '#ffffff');
  assert.equal(paint.fill.stops.at(-1).color, '#00ff80');
  assert.equal(paint.strokeEnabled, false);
  assert.deepEqual(paint, ellipsePlan(plain));
  assert.deepEqual(both, original);
  assert.equal(hwp5DrawingPaintPlan(both).error, 'UnsupportedHwp5DrawingFill');
  const converted = {
    ...both,
    fileVersion: 0x05010001,
    borderLayout: 'observed13',
    tailLayout: 'alpha_shadow_metadata',
  };
  for (const [kind, state] of [
    [1, 'linear_gradient'],
    [2, 'center_gradient'],
    [3, 'conical_gradient'],
    [4, 'square_gradient'],
  ]) {
    const v = {
      ...converted,
      gradient: { ...gradient, kind, angle: 10, center_x: 10, center_y: 10 },
    };
    assert.equal(hwp5DrawingPaintPlan(v).fill.state, state);
    if (kind === 4) assert.equal(ellipsePlan(v).fill.state, state);
    for (const patch of [
      { alpha: { ...v.alpha, pattern: 1 } },
      { pattern: { ...v.pattern, kind: 2 } },
      { additional_bytes: 0 },
    ])
      assert.equal(hwp5DrawingPaintPlan({ ...v, ...patch }).state, 'unavailable');
  }
  for (const patch of [
    { alpha: { ...both.alpha, gradient: 1 } },
    { alpha: { ...both.alpha, pattern: 1 } },
    { pattern: { ...both.pattern, kind: 1 } },
    { pattern: { ...both.pattern, background: 0xffffffff } },
    { gradient: { ...gradient, kind: 3 } },
    { gradient: { ...gradient, center_y: 101 } },
    { gradient: { ...gradient, blur: 0 } },
    { gradient: { ...gradient, colors: [0xffffff, 0xffffffff] } },
    { additional_bytes: 0 },
  ])
    assert.equal(ellipsePlan({ ...both, ...patch }), undefined, JSON.stringify(patch));
});

test('a converted 5.1.0.1 solid ellipse of zero stored width keeps its hairline', () => {
  const style = {
    ...source,
    border: { ...source.border, width: 0, color: 0xff, attributes: { raw: 0xc0000041 } },
    borderLayout: 'observed13',
    tailLayout: 'alpha_shadow_metadata',
    fileVersion: 0x05010001,
  };
  const snapshot = structuredClone(style);
  const expected = {
    state: 'planned',
    fill: { state: 'none' },
    strokeEnabled: true,
    strokeColor: '#ff0000',
    lineWidth: 0.16,
    dash: [],
  };
  assert.deepEqual(ellipsePlan(style), expected);
  assert.deepEqual(ellipsePlan({ ...style, fileVersion: 0x05000400 }), expected);
  for (const patch of [
    { fileVersion: 0x05010000 },
    { tailLayout: 'fill_only' },
    { extra_bytes: 1 },
    { shadow: { ...source.shadow, kind: 1 } },
    { metadata: { ...source.metadata, shadow_alpha: 1 } },
    { border: { ...style.border, attributes: { raw: 0xc0000042 } } },
    { border: { ...style.border, color: 0xffffffff } },
  ])
    assert.equal(ellipsePlan({ ...style, ...patch }), undefined);
  assert.deepEqual(style, snapshot);
});

test('an open group segment retains its brush without filling an area', () => {
  const style = {
    ...source,
    fill_flags: 4,
    gradient_colors: 2,
    additional_bytes: 1,
    alpha: { ...source.alpha, gradient: 0 },
    gradient: {
      kind: 3,
      angle: 90,
      center_x: 0,
      center_y: 0,
      blur: 50,
      blur_center: 50,
      colors: [0xffffcc, 0xffffff],
      positions: [],
    },
  };
  const before = structuredClone(style);
  const rect = hwp5DrawingPaintPlan(style),
    line = hwp5DrawingPaintPlan({ ...style, openSegment: true });
  assert.equal(rect.fill.state, 'conical_gradient');
  assert.deepEqual(line.fill, { state: 'none' });
  assert.deepEqual(line.stroke, rect.stroke);
  assert.equal(
    hwp5DrawingPaintPlan({ ...style, gradient: { ...style.gradient, angle: 1.5 } }).state,
    'unavailable',
  );
  assert.deepEqual(style, before);
});

test('only the paired writer encoding permits the inactive brushes on a square-ended line', () => {
  const raw = {
    flags: 0x046a2000,
    component_attributes: 0x80000,
    rotation_angle: 0,
    matrix_pairs: 1,
    component_extra_bytes: 87,
    width: 0,
    height: 4024,
  };
  const style = {
    ...source,
    fileVersion: 0x05010001,
    borderLayout: 'observed13',
    tailLayout: 'alpha_shadow_metadata',
    border: { ...source.border, width: 0, attributes: { raw: 0xc0061841 } },
    fill_flags: 5,
    additional_bytes: 1,
    pattern: { kind: -1, background: 0xffffff, foreground: 0 },
    alpha: { pattern: 0, gradient: 0, image: null },
    gradient: {
      kind: 2,
      center_x: 50,
      center_y: 50,
      angle: 0,
      blur: 50,
      blur_center: 50,
      positions: [],
      colors: [0xffffff, 0],
    },
  };
  const endpoint = {
    attributes: 0,
    points: [
      [0, 0],
      [0, 4024.0002],
    ],
  };
  assert(pairedSquareLine(raw, style, endpoint));
  for (const patch of [
    { height: 4013 },
    { width: 2 },
    { rotation_angle: 90 },
    { component_extra_bytes: 0 },
  ])
    assert(!pairedSquareLine({ ...raw, ...patch }, style, endpoint));
  for (const patch of [
    { fileVersion: 0x05000400 },
    { shadow: { kind: 1 } },
    { border: { ...style.border, attributes: { raw: 0xc0051441 } } },
    { gradient: { ...style.gradient, positions: [5] } },
    { alpha: { pattern: 1, gradient: 0 } },
  ])
    assert(!pairedSquareLine(raw, { ...style, ...patch }, endpoint));
  assert(!pairedSquareLine(raw, style, { ...endpoint, attributes: 1 }));
});
