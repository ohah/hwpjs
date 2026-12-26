import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { pasteLook, selectionLines } from '../web/preview/styled-clipboard.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);

test('pasted text keeps its look in an HWPX paragraph with a picture', async () => {
  let runtime = createReaderRuntime({ wasmModule }),
    content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  const bytes = readFileSync('legacy/rust/crates/hwp-core/tests/fixtures/noori.hwpx');
  await send({ kind: 'load', format: 'hwpx', bytes: new Uint8Array(bytes) });
  await send({ kind: 'enable' });
  const lines = (paragraph, endUnit) =>
    selectionLines(content, [{ section: 0, paragraph, startUnit: 0, endUnit }]);
  const looks = (line) => line.runs.map((run) => [run.text, run.character]);
  // A line with a blue part, and the last paragraph, which holds a picture alone.
  const source = content.paragraphs.find(
    (p) =>
      !p.tableCell &&
      !p.text.includes('\ufffc') &&
      lines(p.paragraph, p.text.length)[0].runs.length > 2,
  );
  const [line] = lines(source.paragraph, source.text.length);
  const host = content.paragraphs.filter((p) => !p.tableCell).at(-1);
  assert.equal(host.text, '\ufffc');
  const first = Buffer.from((await send({ kind: 'save' })).bytes);
  const at = { section: 0, paragraph: host.paragraph, unit: 1 };
  const pasted = [{ ...line, runs: [] }, line];
  await send({
    kind: 'replace-paragraph-ranges',
    ranges: [{ section: 0, paragraph: host.paragraph, startUnit: 1, endUnit: 1 }],
    text: '\n' + source.text,
    look: pasteLook(content, at, at, pasted),
  });
  const check = () => {
    const added = content.paragraphs.at(-1);
    assert.equal(added.text, source.text);
    assert.deepEqual(looks(lines(added.paragraph, added.text.length)[0]), looks(line));
  };
  check();
  const saved = (await send({ kind: 'save' })).bytes;
  // The text and its look go away together.
  assert.equal((await send({ kind: 'undo' })).changed, true);
  assert.deepEqual(Buffer.from((await send({ kind: 'save' })).bytes), first);
  runtime = createReaderRuntime({ wasmModule });
  await send({ kind: 'load', format: 'hwpx', bytes: new Uint8Array(saved) });
  await send({ kind: 'enable' });
  check();
});
