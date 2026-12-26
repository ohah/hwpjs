import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  findTextStretches,
  planTextStretches,
} from '../packages/core/src/commands/text-stretches.ts';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixture = (name) =>
  new Uint8Array(
    readFileSync(new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url)),
  );
const texts = ({ paragraphs }) => paragraphs.map(({ text }) => text.replaceAll('\ufffc', ''));

for (const format of ['hwp5', 'hwpx'])
  test(`${format}: text over the ends of paragraphs is found and replaced at once`, async () => {
    let runtime;
    const open = async (bytes) => {
      runtime = createReaderRuntime({ wasmModule });
      await runtime.request({ kind: 'load', format, bytes });
      return (await runtime.request({ kind: 'enable' })).content;
    };
    const content = await open(fixture(`parashape.${format === 'hwp5' ? 'hwp' : 'hwpx'}`));
    const before = texts(content);
    const found = findTextStretches({ content }, 'PT\n문단', { matchCase: false });
    assert.deepEqual(
      found.map(({ first, last, endUnit }) => [first, last, endUnit]),
      [
        [2, 3, 2],
        [3, 4, 2],
      ],
    );
    const replace = async (now, query, text) => {
      const [last, ...earlier] = planTextStretches(
        { content: now },
        findTextStretches({ content: now }, query).map((row) => ({ ...row, text })),
      );
      return runtime.request({ kind: 'replace-paragraph-ranges', ...last, earlier });
    };
    const joined = texts((await replace(content, '\n', '\t')).content);
    assert.deepEqual(joined, [before.join('\t')]);
    const back = (await runtime.request({ kind: 'undo' })).content;
    assert.deepEqual(texts(back), before);
    const apart = texts((await replace(back, '\n', '\n\n')).content);
    assert.deepEqual(
      apart,
      before.flatMap((text, index) => (index ? ['', text] : [text])),
    );
    const { bytes } = await runtime.request({ kind: 'save', allowStaleLayout: true });
    assert.deepEqual(texts(await open(new Uint8Array(bytes))), apart);
  });

test('text in cells does not go over into the next cell', () => {
  const row = (paragraph, text, listNode) => ({
    section: 0,
    paragraph,
    text,
    editable: true,
    ...(listNode ? { tableCell: { tableNode: 1, listNode } } : { selectionOwner: 'body' }),
  });
  const paragraphs = [row(0, 'a'), row(1, 'x', 2), row(2, 'y', 2), row(3, 'x', 3), row(4, 'b')];
  const state = { content: { format: 'hwpx', paragraphs, totalParagraphs: 5 } };
  assert.deepEqual(
    findTextStretches(state, '\n').map(({ first, last }) => [first, last]),
    [
      [0, 4],
      [1, 2],
    ],
  );
  const [body] = planTextStretches(state, [
    { section: 0, first: 0, startUnit: 1, last: 4, endUnit: 0, text: '' },
  ]);
  assert.deepEqual(
    body.ranges.map(({ paragraph }) => paragraph),
    [0, 4],
  );
});
