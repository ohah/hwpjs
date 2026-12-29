import assert from 'node:assert/strict';
import test from 'node:test';
import { projectHwp5GroupCurves } from '../../web/preview/hwp5-group-curve-content.mjs';
import { curveTextFrame } from '../../web/preview/curve-text-frame.mjs';
import { curvePageCompositionConnected } from '../../web/preview/curve-page-composition-policy.mjs';

function fixture() {
  const component = { section: 0, component_node: 3, owner_node: 2 };
  const anchor = { section: 0, hostParagraph: 6, anchorUnit: 1 };
  const matrix = [1, 0, 0, 0, 1, 0];
  const content = {
    hwp5CurvePoints: [
      {
        ...component,
        layout: 'observed_i32_points',
        raw_points: [
          [50, 0],
          [0, 50],
          [0, 800],
          [50, 850],
          [50, 0],
        ],
        segments: [1, 0, 1, 0],
        extra_bytes: 4,
      },
    ],
    hwp5DrawingLocalTransforms: [{ ...component, matrix }],
    hwp5DrawingStyles: [
      {
        ...component,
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
      },
    ],
    hwp5DrawingBodies: [
      {
        section: 0,
        ownerNode: 3,
        controlNode: 1,
        kind: 'body',
        listNode: 4,
        source: { last_width: 900 },
      },
    ],
  };
  const root = {
    ...anchor,
    containerNode: 2,
    source: {
      shape_children: [{ kind: 'curve', node: 3 }],
      group_context: null,
      geometry: { treat_as_character: true },
    },
  };
  const frame = {
    ...anchor,
    controlNode: 1,
    curveNode: 3,
    parentContainer: 2,
    rootAnchor: 2,
    original: { width: 900, height: 850 },
    rendering: { matrix, matrix_error: null, angle: 0, flip: [false, false], reverse: null },
  };
  const member = {
    section: 0,
    drawingNode: 3,
    controlNode: 1,
    kind: 'body',
    listNode: 4,
    text: { list_node: 4 },
  };
  return [content, [root], [frame], [member]];
}
test('the line between two curved intervals keeps its endpoints and text belongs to the body list', () => {
  const input = fixture(),
    before = structuredClone(input);
  const [item] = projectHwp5GroupCurves(...input);
  assert.deepEqual(input, before);
  assert.equal(item.hostParagraph, 6);
  assert.equal(item.anchorUnit, 1);
  assert.equal(item.source.text.node, 4);
  const geometry = item.source.hwp5Curve.geometry;
  assert.deepEqual(
    geometry.commands.map((c) => c.kind),
    ['moveTo', 'bezierCurveTo', 'lineTo', 'bezierCurveTo', 'lineTo', 'closePath'],
  );
  assert.equal(geometry.bounds.x, 0);
  const projected = {
    state: 'placed',
    curveNode: 3,
    rootNode: 2,
    rootRectangle: { x: 23, y: 7, width: 12, height: 12 },
  };
  const result = curveTextFrame(item.source, projected);
  assert.equal(result.state, 'selected');
  assert.equal(result.rectangle.width, 12);
  item.source.text.last_width += 2;
  assert.equal(curveTextFrame(item.source, projected).error, 'CurveTextFrameWidthMismatch');
});
test('grouped curve text rejects disconnected owners and unsupported segments', () => {
  for (const mutate of [
    (a) => a[2][0].rootAnchor++,
    (a) => a[2][0].parentContainer++,
    (a) => a[2][0].anchorUnit++,
    (a) => a[2][0].rendering.angle++,
    (a) => (a[2][0].rendering.flip[0] = true),
    (a) => a[3][0].section++,
    (a) => a[3][0].text.list_node++,
    (a) => a[3][0].controlNode++,
    (a) => a[3].push(a[3][0]),
    (a) => (a[0].hwp5CurvePoints[0].segments[1] = 2),
    (a) => a[0].hwp5DrawingBodies.push(a[0].hwp5DrawingBodies[0]),
    (a) => (a[0].hwp5DrawingBodies[0].source.last_width = 0),
    (a) => (a[0].hwp5CurvePointErrors = [{ section: 0 }]),
  ]) {
    const a = fixture();
    mutate(a);
    assert.deepEqual(projectHwp5GroupCurves(...a), []);
  }
});
test('page numbering and grouped curve text can coexist in a bound HWP5 endnote', () => {
  const a = fixture(),
    curveTextSources = projectHwp5GroupCurves(...a);
  const value = {
    format: 'hwp5',
    pageSettings: [{}],
    hwp5PageNumberSource: {},
    containers: a[1],
    curveTextSources,
    paragraphFlows: [
      {
        section: 0,
        paragraph: 6,
        host: 'endnote',
        top_level: false,
        note_context: { note_node: 7, list_node: 8, kind: 'endnote' },
      },
    ],
  };
  assert.ok(curvePageCompositionConnected(value));
  assert.equal(curvePageCompositionConnected({ ...value, format: 'hwpx' }), false);
  assert.equal(curvePageCompositionConnected(value, [() => 0]), false);
  assert.equal(
    curvePageCompositionConnected({
      ...value,
      paragraphFlows: [{ section: 0, paragraph: 6, host: 'body', top_level: true }],
    }),
    false,
  );
  delete value.paragraphFlows[0].note_context;
  assert.equal(curvePageCompositionConnected(value), false);
});
