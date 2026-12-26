import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { sourceTextChange } from '../../web/preview/text-offsets.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const fixture = readFileSync(
  new URL('../../legacy/rust/crates/hwp-core/tests/fixtures/example.hwp', import.meta.url),
);

test('Enter로 만든 문단에 탭을 넣은 뒤에도 입력, 나누기, 합치기, 저장이 된다', async () => {
  const wasmModule = await WebAssembly.compile(wasm);
  let reader, content;
  const send = async (message) => {
    const reply = await reader.request(message);
    if (reply.content?.paragraphs) content = reply.content;
    assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
    return reply;
  };
  const open = async (bytes) => {
    reader = createReaderRuntime({ wasmModule });
    await send({ kind: 'load', format: 'hwp5', bytes: new Uint8Array(bytes) });
    await send({ kind: 'enable' });
  };
  const text = (paragraph) =>
    content.paragraphs.find((row) => row.section === 0 && row.paragraph === paragraph).text;
  const change = (paragraph, startUnit, endUnit, value) =>
    sourceTextChange(
      { startUnit, endUnit, text: value },
      content.paragraphs.find((row) => row.section === 0 && row.paragraph === paragraph)
        .sourceOffsets,
    );
  const splice = (paragraph, startUnit, endUnit, value) =>
    send({
      kind: 'splice',
      section: 0,
      paragraph,
      ...change(paragraph, startUnit, endUnit, value),
    });
  const split = (paragraph, unit) => {
    const { startUnit } = change(paragraph, unit, unit, '');
    return send({ kind: 'split', section: 0, paragraph, atUnit: startUnit, endUnit: startUnit });
  };

  await open(fixture);
  const left = text(12);
  await split(12, left.length);
  await splice(13, 0, 0, '\t');
  await splice(13, 1, 1, '가나');
  await splice(13, 3, 3, '\n다');
  assert.equal(text(13), '\t가나\n다');
  await split(13, 2);
  assert.deepEqual([text(13), text(14)], ['\t가', '나\n다']);
  await splice(14, 0, 0, '\t');
  await send({ kind: 'merge', section: 0, paragraph: 13, rightParagraph: 14 });
  assert.equal(text(13), '\t가\t나\n다');

  const { bytes } = await send({ kind: 'save', allowStaleLayout: true });
  await open(bytes);
  assert.deepEqual([text(12), text(13)], [left, '\t가\t나\n다']);
});
