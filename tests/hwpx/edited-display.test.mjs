import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL(`../../apps/docs/docs/public/editor/fixtures/${name}`, import.meta.url)),
  );

async function open(name) {
  const runtime = createReaderRuntime({ wasmModule, copiesReplies: true });
  const send = async (message) => {
    const reply = await runtime.request(message);
    assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
    if (reply.content) runtime.keepContent(reply, reply.content);
    return reply;
  };
  let { content } = await send({ kind: 'load', format: 'hwpx', bytes: fixture(name) });
  content = (await send({ kind: 'enable' })).content ?? content;
  // What an edit shows has to be what the whole saved document shows.
  const edit = async (message) => {
    const before = content;
    const { content: shown } = await send(message);
    ({ content } = await send({ kind: 'refresh' }));
    assert.deepEqual(shown, content, message.kind);
    return { before, shown };
  };
  return { edit, send, content: () => content };
}

for (const name of ['table-caption.hwpx', 'headerfooter.hwpx', 'lists.hwpx'])
  test(`an edited ${name} shows what its saved document shows`, async () => {
    const document = await open(name);
    const own = () =>
      document
        .content()
        .paragraphs.find((row) => row.plainEditable && /^[^\t\u00a0\u2007]{3,}$/.test(row.text));
    const { section, paragraph } = own();
    const at = { section, paragraph };
    const type = (startUnit, endUnit, text) =>
      document.edit({ kind: 'splice', ...at, startUnit, endUnit, text });
    await type(1, 1, '가');
    await type(1, 2, '나 다');
    await document.edit({ kind: 'split', ...at, atUnit: 2, endUnit: 2 });
    await type(0, 0, '<&>');
    await document.edit({ kind: 'undo' });
    await document.edit({ kind: 'undo' });
    await document.edit({ kind: 'redo' });
  });

test('a typed letter keeps every other part of the display', async () => {
  const document = await open('lists.hwpx');
  // The first paragraph holds the columns of the section.
  const index = document
    .content()
    .paragraphs.findLastIndex(
      (row) => row.plainEditable && /^[^\t\u00a0\u2007]{3,}$/.test(row.text),
    );
  const { section, paragraph } = document.content().paragraphs[index];
  const type = (text) =>
    document.edit({ kind: 'splice', section, paragraph, startUnit: 1, endUnit: 1, text });
  await type('가');
  const { before, shown } = await type('나');
  assert.equal(shown.paragraphFlows, before.paragraphFlows);
  assert.notEqual(shown.paragraphs[index], before.paragraphs[index]);
  assert.ok(shown.paragraphs.every((row, at) => at === index || row === before.paragraphs[at]));
  // A tab has a record of its own, so everything is read again.
  const tab = await type('\t');
  assert.notEqual(tab.shown.paragraphFlows, tab.before.paragraphFlows);
});
