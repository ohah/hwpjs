// What the worker sends after an edit, and that the unchanged parts of a document stay the same objects.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { applyContentPatch, diffContent } from '../src/internal/content-sharing.ts';
import { createWorkerEditorRuntime } from '../src/worker-runtime.ts';
import { createReaderRuntime } from '../../../web/preview/reader-runtime.mjs';

const root = new URL('../../../', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);

test('a patch turns the content before into the content after and keeps equal parts', () => {
  const before = {
    paragraphs: [{ text: 'a', ranges: [{ start: 0 }] }, { text: 'b' }, { text: 'c' }],
    tables: [{ cells: [1, 2, 3] }],
    gone: 1,
    none: undefined,
    nan: NaN,
  };
  assert.equal(diffContent(before, structuredClone(before)), null);
  for (const change of [
    (value) => (value.paragraphs[1].text = 'B'),
    (value) => (value.paragraphs[0].ranges[0].start = 1),
    (value) => value.paragraphs.splice(1, 0, { text: 'new' }),
    (value) => delete value.gone,
    (value) => (value.tables = null),
    (value) => (value.added = { bytes: new Uint8Array([1, 2]) }),
    (value) => (value.none = null),
    (value) => (value.paragraphs = {}),
  ]) {
    const after = structuredClone(before);
    change(after);
    const patch = structuredClone(diffContent(before, after));
    const result = applyContentPatch(before, patch);
    assert.deepEqual(result, after);
    if (Array.isArray(result.paragraphs) && result.paragraphs.length === 3)
      assert.equal(result.paragraphs[2], before.paragraphs[2]);
    if (result.tables) assert.equal(result.tables, before.tables);
  }
  assert.throws(() => applyContentPatch([], { items: [[3, { value: 1 }]] }), /InvalidContentPatch/);
  assert.throws(() => applyContentPatch(1, { fields: [] }), /InvalidContentPatch/);
});

/** The worker module in this process, with messages that are cloned as between threads. */
async function worker(t, forget = false) {
  const sent = [];
  let receive;
  const previous = { postMessage: globalThis.postMessage, onmessage: globalThis.onmessage };
  t.after(() => Object.assign(globalThis, previous));
  globalThis.postMessage = (value) => {
    sent.push(structuredClone(value));
    const data = structuredClone(value);
    if (forget) delete data.contentId;
    receive({ data });
  };
  await import(`../src/worker.ts?${Math.random()}`);
  const handle = globalThis.onmessage;
  return {
    sent,
    worker: {
      addEventListener: (kind, listener) => kind === 'message' && (receive = listener),
      removeEventListener() {},
      terminate() {},
      postMessage: (value) => queueMicrotask(() => handle({ data: structuredClone(value) })),
    },
  };
}

for (const [format, name] of [
  ['hwpx', 'charshape.hwpx'],
  ['hwp5', 'charshape.hwp'],
])
  test(`${format}: only the edited paragraph travels, and the rest keeps its identity`, async (t) => {
    const port = await worker(t);
    const runtime = createWorkerEditorRuntime({
      wasmModule,
      workerFactory: () => port.worker,
      workerURL: 'worker.js',
    });
    const reference = createReaderRuntime({ wasmModule });
    const bytes = await readFile(new URL('apps/docs/docs/public/editor/fixtures/' + name, root));
    const send = async (message) => {
      const [reply, expected] = await Promise.all([
        runtime.request(structuredClone(message)),
        reference.request(structuredClone(message)),
      ]);
      assert.equal(reply.error, undefined);
      const { currentReference: _, ...rest } = expected.content;
      for (const key of Object.keys(rest))
        if (!/Scope$/.test(key) && key !== 'paragraphs')
          assert.deepEqual(plain(reply.content[key]), plain(rest[key]), key);
      assert.deepEqual(
        reply.content.paragraphs.map(visible),
        expected.content.paragraphs.map(visible),
      );
      return reply.content;
    };
    const plain = (value) => JSON.parse(JSON.stringify(value ?? null));
    const visible = ({ currentReference: _, ...row }) => plain(row);
    await send({ kind: 'load', format, bytes: new Uint8Array(bytes) });
    const type = (startUnit) =>
      send({ kind: 'splice', section: 0, paragraph: 1, startUnit, endUnit: startUnit, text: '가' });
    await runtime.request({ kind: 'enable' });
    await reference.request({ kind: 'enable' });
    const first = await type(0);
    const second = await type(1);
    const envelope = port.sent.at(-1);
    assert.equal(envelope.reply.content, undefined);
    assert.deepEqual(
      envelope.contentPatch.fields
        .find(([key]) => key === 'paragraphs')[1]
        .items.map(([index]) => index)
        .includes(1),
      true,
    );
    assert.notEqual(second, first);
    assert.equal(second.characterShapes, first.characterShapes);
    if (format === 'hwpx') {
      assert.deepEqual(
        second.paragraphs.map((row, index) => row === first.paragraphs[index]),
        second.paragraphs.map((_, index) => index !== 1),
      );
      assert.ok(JSON.stringify(envelope).length * 10 < JSON.stringify(second).length);
    }
    assert.ok(Object.isFrozen(second) && Object.isFrozen(second.paragraphs[1]));
    await send({ kind: 'undo' });
    runtime.dispose();
  });

test('a worker that does not number its contents still gets and sends whole ones', async (t) => {
  const port = await worker(t, true);
  const runtime = createWorkerEditorRuntime({
    wasmModule,
    workerFactory: () => port.worker,
    workerURL: 'worker.js',
  });
  const bytes = await readFile(
    new URL('apps/docs/docs/public/editor/fixtures/charshape.hwpx', root),
  );
  await runtime.request({ kind: 'load', format: 'hwpx', bytes: new Uint8Array(bytes) });
  await runtime.request({ kind: 'enable' });
  const reply = await runtime.request({
    kind: 'splice',
    section: 0,
    paragraph: 1,
    startUnit: 0,
    endUnit: 0,
    text: '가',
  });
  assert.equal(reply.content.paragraphs[1].text[0], '가');
  assert.equal(port.sent.at(-1).contentPatch, undefined);
  runtime.dispose();
});
