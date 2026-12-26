import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import {
  alignedMoves,
  floatingObjects,
  neighbourInOrder,
  objectOffsetPatch,
  objectSize,
} from '../web/preview/object-arrangement.mjs';
import { objectMovePlacement } from '../web/preview/object-move-geometry.mjs';
import { sourceTextChange } from '../web/preview/text-offsets.mjs';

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
    async edit(edits, more = {}) {
      const reply = await ask({ kind: 'edit-objects', edits, ...more });
      content = reply.content ?? content;
      return reply;
    },
    refuse: (edits) => runtime.request({ kind: 'edit-objects', edits }),
    async travel(kind) {
      ({ content } = await ask({ kind }));
    },
    save: async () => (await ask({ kind: 'save', allowStaleLayout: true })).bytes,
  };
}
const objects = (content) =>
  floatingObjects(content, 0).map(({ target, node, order }) => ({
    node,
    order,
    place: objectMovePlacement(content, target),
  }));
const orders = (content) =>
  Object.fromEntries(objects(content).map(({ order, place }) => [place.verticalOffset, order]));

for (const [format, name] of [
  ['hwpx', 'shaperect.hwpx'],
  ['hwp5', 'shaperect.hwp'],
]) {
  test(
    format + ': the order of an object changes in one step and is there after saving',
    async () => {
      const document = await open(format, fixture(name));
      const before = orders(document.content),
        [lowest] = objects(document.content);
      const top = Math.max(...Object.values(before));
      await document.edit([{ action: 'order', section: 0, node: lowest.node, place: 'front' }]);
      const raised = { ...before, [lowest.place.verticalOffset]: top + 1 };
      assert.deepEqual(orders(document.content), raised);
      const saved = await open(format, await document.save());
      assert.deepEqual(orders(saved.content), raised);
      await document.travel('undo');
      assert.deepEqual(orders(document.content), before);
      // It is at the back already.
      const reply = await document.edit([
        { action: 'order', section: 0, node: objects(document.content)[0].node, place: 'back' },
      ]);
      assert.equal(reply.meta?.changed ?? reply.changed, false);
    },
  );

  test(
    format + ': one undo takes back a move of several objects and what was joined to it',
    async () => {
      const document = await open(format, fixture(name));
      const start = objects(document.content);
      const move = (dx, dy) =>
        objects(document.content).map(({ node, place }) => ({
          action: 'geometry',
          selector: { kind: 'drawing', section: 0, node },
          patch: objectOffsetPatch(place, dx, dy),
        }));
      await document.edit(move(10, 0));
      await document.edit(move(0, -4), { undoWithPrevious: true });
      for (const [index, { place }] of objects(document.content).entries()) {
        assert.equal(place.horizontalOffset, start[index].place.horizontalOffset + 750);
        assert.equal(place.verticalOffset, start[index].place.verticalOffset - 300);
      }
      await document.travel('undo');
      assert.deepEqual(objects(document.content), start);
      // A refused edit takes the ones before it back.
      const [first] = move(5, 5);
      const refused = await document.refuse([
        first,
        {
          action: 'geometry',
          selector: { kind: 'drawing', section: 0, node: 1 },
          patch: { width: 9 },
        },
      ]);
      assert.ok(refused.error);
      await document.travel('redo');
      assert.equal(
        objects(document.content)[0].place.horizontalOffset,
        start[0].place.horizontalOffset + 750,
      );
    },
  );

  test(format + ': several objects go together', async () => {
    const document = await open(format, fixture(name));
    const start = objects(document.content);
    const [row] = document.content.paragraphs.filter(({ text }) => text.includes('\ufffc'));
    const marks = [...row.text].flatMap((letter, unit) => (letter === '\ufffc' ? [unit] : []));
    const edits = marks
      .slice(-2)
      .reverse()
      .map((unit) => ({
        action: 'remove',
        section: 0,
        paragraph: row.paragraph,
        ...sourceTextChange({ startUnit: unit, endUnit: unit + 1 }, row.sourceOffsets),
      }));
    await document.edit(
      edits.map(({ action, section, paragraph, startUnit, endUnit }) => ({
        action,
        section,
        paragraph,
        startUnit,
        endUnit,
      })),
    );
    assert.equal(objects(document.content).length, start.length - 2);
    await document.travel('undo');
    assert.deepEqual(objects(document.content), start);
  });
}

test('boxes line up within the room they take together', () => {
  const boxes = [
    { x: 10, y: 10, width: 20, height: 10 },
    { x: 40, y: 50, width: 10, height: 30 },
  ];
  assert.deepEqual(alignedMoves(boxes, 'left'), [
    { dx: 0, dy: 0 },
    { dx: -30, dy: 0 },
  ]);
  assert.deepEqual(alignedMoves(boxes, 'bottom'), [
    { dx: 0, dy: 60 },
    { dx: 0, dy: 0 },
  ]);
  assert.deepEqual(alignedMoves(boxes.slice(1), 'left'), []);
});

test('the stored size of a picture and a shape is known for sizing them together', () => {
  const geometry = { width: 300, height: 150 };
  const content = {
    pictures: [{ section: 0, pictureNode: 4, geometry }],
    lines: [{ section: 0, anchorNode: 7, placement: { geometry: { width: 90, height: 0 } } }],
  };
  assert.deepEqual(objectSize(content, { kind: 'picture', section: 0, pictureNode: 4 }), geometry);
  assert.deepEqual(objectSize(content, { kind: 'drawing', section: 0, drawingNode: 7 }), {
    width: 90,
    height: 0,
  });
  assert.equal(objectSize(content, { kind: 'drawing', section: 0, drawingNode: 8 }), null);
});

test('a step goes past the nearest object that touches', () => {
  const at = (node, order, x, behind = false) => ({ node, order, behind, target: { x } });
  const all = [at(1, 0, 0), at(2, 1, 500), at(3, 2, 5, true), at(4, 3, 5)];
  const box = ({ x }) => ({ x, y: 0, width: 10, height: 10 });
  assert.equal(neighbourInOrder(all, 1, true, box), 4);
  assert.equal(neighbourInOrder(all, 4, false, box), 1);
  assert.equal(neighbourInOrder(all, 2, true, box), 4);
  assert.equal(neighbourInOrder(all, 1, false, box), null);
});
