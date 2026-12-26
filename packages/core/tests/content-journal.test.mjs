// Undo, redo, Enter and joining paragraphs build the next content from the one before.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createContentJournal } from '../src/internal/content-journal.ts';
import {
  applyContentPatch,
  diffContent,
  invertContentPatch,
} from '../src/internal/content-sharing.ts';
import { createWorkerReaderDataRuntime } from '../src/internal/worker-reader-data-runtime.ts';

const root = new URL('../../../', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);

const rows = (count) =>
  Array.from({ length: count }, (_, paragraph) => ({ paragraph, text: `${paragraph}` }));
const renumbered = (list) => list.map((row, paragraph) => ({ ...row, paragraph }));

test('a patch has one that takes it back', () => {
  const before = { paragraphs: rows(300), tables: [{ cells: [1] }], gone: 1 };
  for (const change of [
    (value) => (value.paragraphs[1].text = 'B'),
    (value) => {
      value.paragraphs.splice(100, 0, { paragraph: 0, text: 'new' });
      value.paragraphs = renumbered(value.paragraphs);
    },
    (value) => {
      value.paragraphs.splice(100, 2);
      value.paragraphs = renumbered(value.paragraphs);
      value.paragraphs[200].text = 'behind';
    },
    (value) => delete value.gone,
    (value) => (value.added = 1),
    (value) => (value.tables = null),
  ]) {
    const after = structuredClone(before);
    change(after);
    const patch = diffContent(before, after);
    const back = structuredClone(invertContentPatch(before, after, patch));
    assert.deepEqual(applyContentPatch(after, back), before);
    const twice = { steps: [patch, back, patch] };
    assert.deepEqual(applyContentPatch(before, twice), after);
    assert.deepEqual(applyContentPatch(after, invertContentPatch(before, after, twice)), before);
  }
});

test('text edits keep the stamp of the pictures, and other edits take a new one', async () => {
  const runtime = createWorkerReaderDataRuntime({ wasmModule });
  const send = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
    return reply.content;
  };
  const { paragraphs } = await send({
    kind: 'load',
    format: 'hwpx',
    bytes: await fixture('charshape.hwpx'),
  });
  await send({ kind: 'enable' });
  const own = paragraphs.findLast((row) => row.plainEditable && row.text.length > 3);
  const at = { section: own.section, paragraph: own.paragraph };
  const type = { kind: 'splice', ...at, startUnit: 1, endUnit: 1, text: '가' };
  const { pictureStamp } = await send(type);
  assert.ok(Number.isInteger(pictureStamp));
  for (const message of [type, { kind: 'split', ...at, atUnit: 2, endUnit: 2 }, { kind: 'undo' }])
    assert.equal((await send(message)).pictureStamp, pictureStamp, message.kind);
  const format = { kind: 'format', ...at, startUnit: 0, endUnit: 1, charShapeId: 0 };
  assert.notEqual((await send(format)).pictureStamp, pictureStamp);
  await runtime.dispose();
});

test('a journal leads between the revisions it knows', () => {
  const journal = createContentJournal();
  const states = [{ text: 'a' }, { text: 'ab' }, { text: 'abc' }, { text: 'x' }];
  const record = (from, to) =>
    journal.record(from, to, states[from], states[to], diffContent(states[from], states[to]));
  const lead = (from, to) =>
    journal.path(from, to)?.reduce((value, patch) => applyContentPatch(value, patch), states[from]);
  record(0, 1);
  record(1, 2);
  // Another edit after two undos starts at the first state again.
  record(0, 3);
  for (const from of [0, 1, 2, 3])
    for (const to of [0, 1, 2, 3]) if (from !== to) assert.deepEqual(lead(from, to), states[to]);
  assert.equal(journal.path(0, 9), null);
  // The same revision that shows something else makes all of it worthless.
  journal.record(3, 3, states[3], states[0], diffContent(states[3], states[0]));
  assert.equal(journal.path(3, 0), null);
});

const fixture = (name) =>
  readFile(new URL(`apps/docs/docs/public/editor/fixtures/${name}`, root)).then(
    (bytes) => new Uint8Array(bytes),
  );
const splice = (reply, runtime) =>
  runtime
    .sharedContent(reply)
    .patch?.fields?.find(([key, { splice: found }]) => key === 'paragraphs' && found)?.[1].splice;

for (const [name, seed] of [
  ['083de85813a1c050-noori.hwpx', 7],
  ['borderfill.hwpx', 11],
  ['charshape.hwpx', 7],
  ['hwpx-page-restart.hwpx', 7],
  ['lists.hwpx', 5],
])
  test(`every edit of ${name} shows what the whole document shows`, async () => {
    const runtime = createWorkerReaderDataRuntime({ wasmModule });
    const send = async (message) => {
      const reply = await runtime.request(message);
      return { ...reply, reply };
    };
    let { content } = await send({ kind: 'load', format: 'hwpx', bytes: await fixture(name) });
    content = (await send({ kind: 'enable' })).content ?? content;
    let state = seed,
      followed = 0;
    const random = (count) => {
      state = (state * 1103515245 + 12345) & 0x7fffffff;
      return state % count;
    };
    for (let step = 0; step < 16; step++) {
      const own = content.paragraphs.filter((row) => row.plainEditable);
      const { section, paragraph, text } = own[random(own.length)];
      const kind = step < 3 ? 0 : random(6);
      const at = random(text.length + 1);
      const message =
        kind < 2
          ? { kind: 'split', section, paragraph, atUnit: at, endUnit: at }
          : kind === 2
            ? { kind: 'merge', section, paragraph, rightParagraph: paragraph + 1 }
            : kind === 3
              ? { kind: 'splice', section, paragraph, startUnit: at, endUnit: at, text: '가' }
              : { kind: kind === 4 ? 'undo' : 'redo' };
      const shown = await send(message);
      // Some paragraphs cannot be joined.
      if (shown.error) continue;
      const change = splice(shown.reply, runtime);
      if (change?.inserted.length + change?.removed === 1 && change.items.length < 5) followed++;
      ({ content } = await send({ kind: 'refresh' }));
      assert.deepEqual(shown.content, content, `${step} ${JSON.stringify(message)}`);
    }
    assert.ok(followed > 3, `${followed} edits followed from the content before`);
    await runtime.dispose();
  });
