import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { sourceTextChange } from '../web/preview/text-offsets.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const png = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const sample = (extension) =>
  readFileSync(`legacy/rust/crates/hwp-core/tests/fixtures/chart.${extension}`);
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  await send({ kind: 'load', format, bytes });
  await send({ kind: 'enable' });
  const row = (paragraph) => content.paragraphs.find((p) => p.paragraph === paragraph);
  return {
    send,
    text: (paragraph) => row(paragraph).text,
    find: (text) => content.paragraphs.find((p) => p.tableCell && p.text === text).paragraph,
    edit: (paragraph, start, end, text) =>
      send({
        kind: 'splice',
        section: 0,
        paragraph,
        ...sourceTextChange({ startUnit: start, endUnit: end }, row(paragraph).sourceOffsets),
        text,
      }),
    async image(paragraph) {
      let place = { reference: row(paragraph).currentReference, start: 0 };
      if (format === 'hwpx') {
        const selector = { section: 0, paragraph: paragraph + 1 };
        const { inlineObjectOwner } = await send({ kind: 'inline-object-owner', selector });
        const { schemaVersion: _, ...owner } = inlineObjectOwner;
        place = { target: { ...owner, unit: 0 } };
      }
      await send({
        kind: 'insert-image',
        request: { ...place, imageBytes: png, width: 3000, height: 2000 },
      });
    },
    async save() {
      const allow = format === 'hwp5' ? { allowStaleLayout: true } : {};
      return new Uint8Array((await send({ kind: 'save', ...allow })).bytes);
    },
  };
}

for (const [format, extension] of [
  ['hwp5', 'hwp'],
  ['hwpx', 'hwpx'],
])
  test(`${format} totals go on beside a picture and past words`, async () => {
    const editor = await open(format, sample(extension));
    const number = editor.find('11.2'),
      total = number + 4;
    const shown = () => editor.text(total).replace(/[«»]/g, '');
    const first = await editor.save();
    assert.equal(shown(), '67.5');
    // A picture beside the number is not part of it.
    await editor.image(number);
    assert.equal(editor.text(number), '\ufffc11.2');
    await editor.edit(number, 5, 5, '5');
    assert.equal(shown(), '67.55');
    // The cell takes words when its number is gone, and the total goes past them.
    await editor.edit(number, 1, 6, '');
    assert.equal(shown(), '56.3');
    await editor.edit(number, 1, 1, '없음');
    assert.equal(editor.text(number), '\ufffc없음');
    assert.equal(shown(), '56.3');
    await editor.edit(number + 1, 0, 0, '1');
    const saved = await editor.save();
    const again = await open(format, saved);
    assert.equal(again.text(number), '\ufffc없음');
    assert.equal(again.text(total), editor.text(total));
    for (let step = 0; step < 5; step++) await editor.send({ kind: 'undo' });
    assert.deepEqual(await editor.save(), first);
  });
