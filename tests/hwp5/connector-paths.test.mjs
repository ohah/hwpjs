import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeHwp5ConnectorPaths } from '../../js/hwp5-drawing-line-endpoints.mjs';
import { connectorReferencePath } from '../../web/preview/connector-reference-path.mjs';
import {
  connectorPaintPlan,
  connectorReferenceContent,
} from '../../web/preview/connector-reference-content.mjs';
import { paintDecoratedLine } from '../../web/preview/decorated-line-paint.mjs';
import { decoratedLineBounds } from '../../web/preview/decorated-line-bounds.mjs';
import { attachHwp5Connectors } from '../../web/preview/hwp5-connector-content.mjs';
import { arrowHeadGeometry } from '../../web/preview/arrow-head-geometry.mjs';

const points = [
  [0, 0],
  [0, 750],
  [1500, 750],
  [1500, 0],
];

test('HWP5 connector snapshots bind each component to just one straight or bent path', () => {
  const decode = (...rows) =>
    decodeHwp5ConnectorPaths(new TextEncoder().encode(JSON.stringify(rows)));
  const line = {
    owner_node: 1,
    component_node: 2,
    connector_node: 3,
    kind: 1,
    points: [points[0], points[1], null, null],
  };
  const bent = { owner_node: 1, component_node: 4, connector_node: 5, kind: 4, points };
  assert.deepEqual(decode(line, bent), [line, bent]);
  for (const bad of [
    line,
    { ...line, connector_node: 4 },
    { ...line, component_node: 1 },
    { ...bent, kind: 1 },
    { ...bent, points: line.points },
    { ...bent, points: [...points.slice(0, 3), [0, NaN]] },
  ])
    assert.throws(() => decode(line, bad), /InvalidHwp5ConnectorPaths/);
});
test('one-way elbow keeps its two bends and turns the arrow with the final leg', () => {
  const source = {
    sourceOnly: true,
    node: 3,
    geometry: {
      raw_type: 'STROKE_ONEWAY',
      controls_present: true,
      controls: ['3', '2', '2', '26'].map((control_type) => ({ control_type })),
    },
  };
  const rendering = {
    sourceOnly: true,
    node: 3,
    coordinateSpace: 'renderingInfo',
    controls: points,
  };
  const path = connectorReferencePath(source, rendering);
  assert.deepEqual(path.route, points);
  assert.notEqual(path.route[1], points[1]);
  const stroke = {
    sourceOnly: true,
    node: 3,
    attributes: {
      style: 'SOLID',
      endCap: 'FLAT',
      outlineStyle: 'NORMAL',
      alpha: '0',
      color: '#123456',
      width: '40',
      headStyle: 'NORMAL',
      tailStyle: 'ARROW',
      tailSz: 'SMALL_SMALL',
      tailfill: '1',
    },
  };
  const plan = connectorPaintPlan(3, path.route, stroke);
  assert.deepEqual(plan.bends, [
    [0, 10],
    [20, 10],
  ]);
  assert.deepEqual(plan.arrows[0].direction, [0, -10]);
  assert.ok(decoratedLineBounds(plan).bottom > 10);
  const commands = [];
  const ctx = new Proxy(
    {},
    {
      get:
        (_, name) =>
        (...args) =>
          commands.push([name, ...args]),
    },
  );
  assert.equal(paintDecoratedLine(ctx, plan, { x: 1, y: 3 }, 2), true);
  const start = commands.findIndex(([k]) => k === 'moveTo');
  assert.deepEqual(commands.slice(start, start + 5), [
    ['moveTo', 1, 1],
    ['lineTo', 1, 11],
    ['lineTo', 21, 11],
    ['lineTo', 21, 1],
    ['stroke'],
  ]);
  assert.equal(
    decoratedLineBounds({
      ...plan,
      bends: [
        [0, NaN],
        [10, 0],
      ],
    }),
    null,
  );
  assert.equal(
    connectorPaintPlan(3, [points[0], points[1], points[2], points[2]], stroke).state,
    'unavailable',
  );
  assert.equal(connectorReferencePath(source, { ...rendering, node: 4 }).state, 'unavailable');
  source.geometry.controls[2].control_type = '3';
  assert.equal(connectorReferencePath(source, rendering).state, 'unavailable');
});
test('concave arrowheads have an interior notch on the stroke axis', () => {
  const shape = arrowHeadGeometry({
    tip: [12, 0],
    length: 12,
    width: 4,
    direction: [1, 0],
    style: 'CONCAVE_ARROW',
  });
  assert.deepEqual(shape, {
    points: [
      [12, 0],
      [0, 2],
      [4, 0],
      [0, -2],
    ],
    closed: true,
  });
});

test('flattened native connector keeps the current unknown-object anchor and a single non-zero axis', () => {
  const source = {
    sourceOnly: true,
    node: 15,
    geometry: {
      flattened_native_id: 610496364,
      raw_type: null,
      known_type: false,
      start: null,
      end: null,
      controls_present: false,
      controls: [],
    },
  };
  const rendering = {
    sourceOnly: true,
    coordinateSpace: 'renderingInfo',
    node: 15,
    endpoints: [
      [0, 0],
      [0, 3600],
    ],
    controls: [],
  };
  const owner = { current: true, node: 15, anchor_node: 15, paragraph: 3, anchor_unit: 7 };
  const editor = {
    connectorRenderingSource: () => rendering,
    connectorPlacementSource: () => ({}),
  };
  const stroke = {
    sourceOnly: true,
    node: 15,
    attributes: {
      style: 'SOLID',
      endCap: 'FLAT',
      outlineStyle: 'NORMAL',
      alpha: '0',
      color: '#000000',
      width: '33',
      headStyle: 'NORMAL',
      tailStyle: 'ARROW',
      tailSz: 'SMALL_SMALL',
      tailfill: '1',
    },
  };
  const read = (o = owner) => connectorReferenceContent(editor, 1, 15, source, stroke, o);
  const { line, error } = read();
  assert.equal(error, null);
  assert.deepEqual([line.paragraph, line.anchorUnit, line.anchorNode], [2, 7, 15]);
  assert.deepEqual(line.referencePlan.endpoints, [
    [0, 0],
    [0, 48],
  ]);
  const [tip] = line.referencePlan.arrows;
  assert.deepEqual([tip.width, tip.length, tip.outline], [7.68, 7.68, true]);
  assert.equal(read({ ...owner, anchor_node: 14 }).error, 'ConnectorOwnerBindingMismatch');
  for (const end of [
    [0, 0],
    [400, 400],
    [-500, 0],
    [0, 0.1],
  ]) {
    rendering.endpoints[1] = end;
    assert.equal(read().error, 'InvalidConnectorPathPoints');
  }
  rendering.endpoints[1] = [3600, 0];
  source.geometry.controls_present = true;
  assert.equal(read().line, null);
  source.geometry.controls_present = false;
  delete source.geometry.flattened_native_id;
  assert.equal(read().error, 'UnresolvedConnectorSubject');
  const concave = connectorPaintPlan(15, rendering.endpoints, {
    ...stroke,
    attributes: {
      ...stroke.attributes,
      width: '42',
      tailStyle: 'CONCAVE_ARROW',
      tailSz: 'MEDIUM_MEDIUM',
    },
  });
  assert.deepEqual(
    concave.arrows.map((p) => [p.width, p.length, p.outline]),
    [[15.36, 15.36, true]],
  );
});

test('plain HWP5 snapshots omit connector diagnostics and a connector requires an available reader', () => {
  const content = { lines: [], hwp5DrawingComponents: [{ section: 0, kind_id: 0x24706963 }] };
  assert.equal(attachHwp5Connectors({}, content), content);
  assert.equal(Object.hasOwn(content, 'connectorErrors'), false);
  content.hwp5DrawingComponents.push({ section: 1, kind_id: 0x24636f6c });
  attachHwp5Connectors({}, content);
  assert.deepEqual(content.connectorErrors, [
    { section: 1, error: 'Hwp5DrawingConnectorPathsAbiUnavailable' },
  ]);
  assert.deepEqual(content.lines, []);
});
