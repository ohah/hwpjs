import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
async function open(name) {
  const reader = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await reader.request(message);
    if (reply.content?.paragraphs) content = reply.content;
    assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
    return reply;
  };
  const bytes = readFileSync(
    new URL(`../../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url),
  );
  await send({ kind: 'load', format: 'hwpx', bytes: new Uint8Array(bytes) });
  await send({ kind: 'enable' });
  const row = (paragraph) => content.paragraphs[paragraph];
  return {
    text: (paragraph) => row(paragraph).text,
    count: () => content.paragraphs.length,
    type: (paragraph, unit, text) =>
      send({ kind: 'splice', section: 0, paragraph, startUnit: unit, endUnit: unit, text }),
    // As the editor asks for it.
    enter: (paragraph, unit) =>
      send({
        kind: 'split',
        section: 0,
        paragraph,
        atUnit: unit,
        endUnit: unit,
        ...(row(paragraph).anchoredSplitAvailable && { anchored: true }),
      }),
    right: (paragraph) =>
      send({ kind: 'paragraph-alignment', section: 0, paragraph, alignment: 'RIGHT' }),
    join: (paragraph) =>
      send({ kind: 'merge', section: 0, paragraph, rightParagraph: paragraph + 1 }),
    undo: () => send({ kind: 'undo' }),
  };
}

test('새 줄에서 탭으로 들여쓰고 다시 Enter를 누른다', async () => {
  const doc = await open('example.hwpx');
  const first = doc.text(1),
    count = doc.count();
  await doc.enter(1, first.length);
  await doc.type(2, 0, '\t가나');
  await doc.enter(2, 3);
  await doc.type(3, 0, '\t다라');
  await doc.enter(3, 2);
  assert.deepEqual([1, 2, 3, 4].map(doc.text), [first, '\t가나', '\t다', '라']);
  for (let step = 0; step < 5; step++) await doc.undo();
  assert.deepEqual([doc.count(), doc.text(1)], [count, first]);
});

test('개체가 있는 줄은 정렬이 다른 다음 줄과 합쳐진다', async () => {
  const doc = await open('textbox.hwpx');
  const first = doc.text(0),
    count = doc.count();
  assert.match(first, /\ufffc/);
  await doc.enter(0, first.length);
  await doc.type(1, 0, '가');
  await doc.right(1);
  await doc.join(0);
  assert.deepEqual([doc.count(), doc.text(0)], [count, `${first}가`]);
});
