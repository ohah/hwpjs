import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { decoratedLinePlan } from '../web/preview/decorated-line-plan.mjs';
import { drawingTextTransform } from '../web/preview/drawing-text-transform.mjs';
import { floatingObjects, groupAround } from '../web/preview/object-arrangement.mjs';
import { placeEdit, resizeEdit, rewrittenFrame } from '../web/preview/object-frame.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL('../apps/docs/docs/public/editor/fixtures/' + name, import.meta.url)),
  );
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  const ask = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, reply.error);
    return reply;
  };
  await ask({ kind: 'load', format, bytes });
  let { content } = await ask({ kind: 'enable' });
  return {
    get content() {
      return content;
    },
    async edit(...edits) {
      content = (await ask({ kind: 'edit-objects', edits })).content ?? content;
    },
    async travel(kind) {
      ({ content } = await ask({ kind }));
    },
    save: async () => (await ask({ kind: 'save', allowStaleLayout: true })).bytes,
  };
}
const change = (name, node, more = {}) => ({
  action: 'rewrite',
  change: name,
  section: 0,
  node,
  ...more,
});
const frames = (content) =>
  floatingObjects(content, 0).map(({ target }) => rewrittenFrame(content, target));
const group = (content) => {
  const { target } = floatingObjects(content, 0).find(({ node }) => groupAround(content, 0, node));
  return rewrittenFrame(content, target);
};
/** Every matrix of an object in a group, which places it on the page. */
const matrices = (content) =>
  [...(content.groupRectangles ?? []), ...(content.hwp5GroupGeometry?.rectangles ?? [])].map(
    ({ source }) => source.rendering?.matrix ?? source.rendering_corners,
  );
const near = (left, right, tolerance = 2) =>
  assert.ok(Math.abs(left - right) <= tolerance, `${left} is not ${right}`);

for (const [format, extension] of [
  ['hwpx', 'hwpx'],
  ['hwp5', 'hwp'],
]) {
  test(format + ': a group moves, grows and turns as one object', async () => {
    const document = await open(format, fixture('shaperect.' + extension));
    const [first, second] = floatingObjects(document.content, 0);
    await document.edit(
      change('group', first.node, {
        members: [
          { node: first.node, x: 0, y: 0 },
          { node: second.node, x: 3000, y: 9000 },
        ],
      }),
    );
    const start = group(document.content),
      before = matrices(document.content);
    assert.deepEqual(start.editable, { size: true, position: true });
    await document.edit(placeEdit(start, { horizontalOffset: 1500, verticalOffset: -700 }));
    const moved = group(document.content);
    assert.equal(moved.frame.horizontalOffset, 1500);
    assert.equal(moved.frame.verticalOffset, -700);
    const { width, height } = moved.frame;
    // The right side stays when the left one is dragged.
    await document.edit(resizeEdit(moved, { width: width * 2 }, { xSide: -1, ySide: 0 }));
    const wide = group(document.content);
    assert.deepEqual(
      [wide.frame.width, wide.frame.height, wide.frame.horizontalOffset],
      [width * 2, height, 1500 - width],
    );
    await document.edit(change('turn-by', wide.node, { value: 90 }));
    const turned = group(document.content);
    assert.equal(turned.angle, 90);
    near(turned.frame.width, width * 2);
    near(turned.frame.height, height);
    const saved = await open(format, await document.save());
    assert.deepEqual(group(saved.content).frame, turned.frame);
    await document.travel('undo');
    await document.travel('undo');
    await document.travel('undo');
    assert.deepEqual(group(document.content).frame, start.frame);
    assert.deepEqual(matrices(document.content), before);
  });

  test(format + ': a turned object grows along its own sides', async () => {
    const document = await open(format, fixture('shaperect.' + extension));
    const [{ node, order }] = floatingObjects(document.content, 0);
    const own = () =>
      rewrittenFrame(
        document.content,
        floatingObjects(document.content, 0).find((object) => object.order === order).target,
      );
    assert.equal(own(), null);
    await document.edit(change('turn-by', node, { value: 30 }));
    const { frame } = own();
    await document.edit(resizeEdit(own(), { width: frame.width + 3000, height: 5000 }));
    near(own().frame.width, frame.width + 3000);
    near(own().frame.height, 5000);
    assert.equal(own().angle, 30);
    await document.edit(change('flip-horizontal', own().node));
    assert.equal(own().angle, 330);
    near(own().frame.width, frame.width + 3000);
    assert.equal(frames(document.content).filter(Boolean).length, 1);
  });
}

test('a dashed line keeps its dashes beside arrow heads', () => {
  const attributes = {
    ...{ color: '#112233', width: '75', style: 'DASH', endCap: 'FLAT', outlineStyle: 'NORMAL' },
    ...{
      alpha: '0',
      headStyle: 'NORMAL',
      tailStyle: 'ARROW',
      tailfill: '1',
      tailSz: 'MEDIUM_MEDIUM',
    },
  };
  const line = {
    node: 3,
    endpoints: [
      [0, 0],
      [7500, 0],
    ],
  };
  const plan = (style) =>
    decoratedLinePlan(line, { sourceOnly: true, node: 3, attributes: { ...attributes, style } });
  assert.deepEqual(plan('DASH').parts, [{ offset: 0, width: 1, dash: [7.2, 4.4] }]);
  assert.equal(plan('DASH').arrows.length, 1);
  assert.equal(plan('SOLID').parts, undefined);
  assert.equal(plan('WAVE').state, 'unavailable');
});

test('a mirrored text box turns without mirroring its letters', () => {
  const corners = [
    [0, 0],
    [7500, 0],
    [7500, 3750],
    [0, 3750],
  ];
  const source = (rendering_corners, flip) => ({
    rectangle: { points: corners },
    rendering: { reverse: null, flip },
    rendering_corners,
  });
  const [a, b, c, d] = corners;
  const plain = drawingTextTransform(source(corners, [false, false]), { x: 0, y: 0 });
  const mirrored = drawingTextTransform(source([b, a, d, c], [true, false]), { x: 0, y: 0 });
  assert.deepEqual(mirrored, plain);
  // A turned group holds the mirror in the corners alone.
  const grouped = drawingTextTransform(source([b, a, d, c], [false, false]), { x: 0, y: 0 });
  assert.deepEqual(grouped, plain);
});
