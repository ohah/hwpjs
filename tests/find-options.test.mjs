// 찾기·바꾸기의 선택 사항이 화면 쪽 찾기와 엔진의 모두 바꾸기에서 같은 곳을 고르는지 봅니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  createParagraphSelection,
  findDocumentTextMatch,
  REPLACE_ALL_COMMAND,
  SPLICE_TEXT_COMMAND,
} from '../packages/core/src/index.ts';
import { createReaderRuntimeFactory } from '../packages/core/src/runtime.ts';
import { createTextMatcher } from '../packages/core/src/state/text-matcher.ts';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixtures = new URL('../legacy/rust/crates/hwp-core/tests/fixtures/', import.meta.url);
const text = 'HWP hwpx Ｈｗｐ 한글 한글은 (한글) 띄어쓰기 띄어 쓰 기 aaa aa';
const cases = [
  ['hwp', undefined, [[4, 7]]],
  [
    'hwp',
    { matchCase: false },
    [
      [0, 3],
      [4, 7],
    ],
  ],
  ['hwp', { matchCase: false, wholeWord: true }, [[0, 3]]],
  [
    '한글',
    { wholeWord: true },
    [
      [13, 15],
      [21, 23],
    ],
  ],
  [
    '띄어 쓰기',
    { ignoreSpace: true },
    [
      [25, 29],
      [30, 36],
    ],
  ],
  ['aa', { wholeWord: true }, [[41, 43]]],
];

test('the options choose the matches of a paragraph', () => {
  for (const [query, options, expected] of cases)
    assert.deepEqual(
      [...createTextMatcher(query, options)(text)].map((at) => [at.startUnit, at.endUnit]),
      expected,
      `${query} ${JSON.stringify(options)}`,
    );
  assert.throws(() => createTextMatcher('a', { regex: true }), /InvalidTextMatchOptions/);
});

for (const [format, name] of [
  ['hwp5', 'headerfooter.hwp'],
  ['hwpx', 'headerfooter.hwpx'],
])
  test(`${format} replaces the same matches in the whole document`, async () => {
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const state = () => editor.getEditorState();
    try {
      const bytes = Uint8Array.from(readFileSync(new URL(name, fixtures)));
      await editor.load(bytes, { format, editable: true });
      const end = state().content.paragraphs[0].text.length,
        at = end + 1;
      const run = async (command, payload) => {
        const result = await editor.dispatchCommand(command, payload);
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        return result;
      };
      await editor.setSelection(
        createParagraphSelection(state(), { section: 0, paragraph: 0, startUnit: end }),
      );
      await run(SPLICE_TEXT_COMMAND, { target: state().selection, text: ` ${text}` });
      for (const [query, match, expected] of cases) {
        const index = await editor.getDocumentTextSnapshot({ token: state().token });
        const found = findDocumentTextMatch(index, query, match && { match });
        assert.deepEqual([found.startUnit - at, found.endUnit - at], expected[0]);
        const { replacements } = await run(REPLACE_ALL_COMMAND, {
          schemaVersion: 1,
          query,
          replacement: '●',
          ...(match && { match }),
          layoutToken: state().token,
          stateVersion: state().stateVersion,
        });
        assert.equal(replacements, expected.length);
        let changed = text;
        for (const [start, end] of expected.toReversed())
          changed = changed.slice(0, start) + '●' + changed.slice(end);
        assert.equal(state().content.paragraphs[0].text.slice(at), changed);
        if (query === '한글') {
          const row = index.native.rows.findIndex((item) => item.text.endsWith(text));
          await editor.undo();
          const part = await run(REPLACE_ALL_COMMAND, {
            schemaVersion: 1,
            query,
            replacement: '●',
            within: { from: { row, unit: at + 14 }, to: { row, unit: at + 23 } },
            layoutToken: state().token,
            stateVersion: state().stateVersion,
          });
          assert.equal(part.replacements, 2);
          assert.equal(
            state().content.paragraphs[0].text.slice(at),
            text.replace('한글은 (한글)', '●은 (●)'),
          );
        }
        await editor.undo();
        assert.equal(state().content.paragraphs[0].text.slice(at), text);
      }
    } finally {
      await editor.dispose();
    }
  });
