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

test('a paragraph that comes in or goes only counts the ones behind it', () => {
  const row = (paragraph) => ({
    paragraph,
    label: `구역 1 · 문단 ${paragraph + 1} · 편집`,
    text: `글 ${paragraph % 7}`,
    nextMergeParagraph: paragraph % 5 ? paragraph + 1 : null,
    ranges: [{ start: 0, end: 3 }],
  });
  const before = { paragraphs: Array.from({ length: 200 }, (_, index) => row(index)) };
  const renumber = (rows) =>
    rows.map((item, paragraph) => ({
      ...item,
      paragraph,
      label: row(paragraph).label,
      nextMergeParagraph: item.nextMergeParagraph === null ? null : paragraph + 1,
    }));
  for (const change of [
    (rows) => rows.splice(40, 0, { ...row(40), text: '새 문단' }),
    (rows) => {
      rows[40].text = '글';
      rows.splice(41, 0, { ...row(41), text: ' 5' }, { ...row(42), text: '더' });
    },
    (rows) => rows.splice(41, 1),
    (rows) => rows.splice(0, 3),
    (rows) => rows.push({ ...row(200), text: '끝' }),
    (rows) => rows.pop(),
    (rows) => {
      rows.splice(10, 0, { ...row(10) });
      rows[150].text = '다른 곳';
    },
  ]) {
    const rows = structuredClone(before.paragraphs);
    change(rows);
    const after = { paragraphs: renumber(rows) };
    const patch = structuredClone(diffContent(before, after));
    const result = applyContentPatch(before, patch);
    assert.deepEqual(result, after);
    const kept = new Set(before.paragraphs.map((item) => item.ranges));
    assert.ok(result.paragraphs.filter((item) => kept.has(item.ranges)).length > 190);
    assert.ok(JSON.stringify(patch).length < 4000);
  }
  const { splice } = diffContent(before.paragraphs, before.paragraphs.slice(1));
  for (const broken of [
    { ...splice, at: -1 },
    { ...splice, removed: 500 },
    { ...splice, moves: [] },
    { ...splice, moves: splice.moves.map(([start, count, keys]) => [start + 1, count, keys]) },
    { ...splice, items: [[500, { value: 1 }]] },
  ])
    assert.throws(
      () => applyContentPatch(before.paragraphs, { splice: broken }),
      /InvalidContentPatch/,
    );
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
      // References, scopes and stamps name one runtime, so two of them never agree on those.
      for (const key of Object.keys(expected.content))
        if (!key.endsWith('Scope') && !['currentReference', 'pictureStamp'].includes(key))
          assert.deepEqual(plain(reply.content[key]), plain(expected.content[key]), key);
      return reply.content;
    };
    const plain = (value) =>
      JSON.parse(
        JSON.stringify(value ?? null, (key, item) =>
          key === 'currentReference' ? undefined : item,
        ),
      );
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
