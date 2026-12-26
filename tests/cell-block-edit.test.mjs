// 떨어져 있는 여러 셀의 글과 서식을 실행 취소 한 단계로 바꾸는 Core 명령을 봅니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  FORMAT_TEXT_RANGES_COMMAND,
  REPLACE_TEXT_RANGES_COMMAND,
} from '../packages/core/src/index.ts';
import { createReaderRuntimeFactory } from '../packages/core/src/runtime.ts';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixtures = new URL('../legacy/rust/crates/hwp-core/tests/fixtures/', import.meta.url);

for (const [format, name] of [
  ['hwp5', 'table-bug.hwp'],
  ['hwpx', 'table-bug.hwpx'],
])
  test(`${format}: 고른 셀의 글과 서식을 한 번에 바꾸고 되돌린다`, async () => {
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const state = () => editor.getEditorState();
    const request = (value) => ({
      schemaVersion: 1,
      layoutToken: state().token,
      stateVersion: state().stateVersion,
      ...value,
    });
    try {
      const bytes = Uint8Array.from(readFileSync(new URL(name, fixtures)));
      await editor.load(bytes, { format, editable: true });
      const table = state().content.tables[0];
      const label = (text) =>
        table.cells
          .flatMap((cell) => cell.paragraphs)
          .find((paragraph) => state().content.paragraphs[paragraph].text === text);
      const cells = [label('동아리명'), label('지도교사')];
      const texts = () => cells.map((paragraph) => state().content.paragraphs[paragraph].text);
      const ranges = cells.map((paragraph) => ({
        section: 0,
        paragraph,
        startUnit: 0,
        endUnit: 4,
      }));

      const replaced = await editor.dispatchCommand(
        REPLACE_TEXT_RANGES_COMMAND,
        request({ edits: ranges.map((range, index) => ({ ...range, text: ['', '이름'][index] })) }),
      );
      assert.equal(replaced.status, 'committed-with-snapshot', replaced.error);
      assert.deepEqual(texts(), ['', '이름']);
      await editor.undo();
      assert.deepEqual(texts(), ['동아리명', '지도교사']);

      const bold = request({
        ranges,
        patch: { character: { bold: true } },
        whenAll: { field: 'character.bold', value: true, patch: { character: { bold: false } } },
      });
      const formatted = await editor.dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, bold);
      assert.equal(formatted.status, 'committed-with-snapshot', formatted.error);
      const stale = await editor.dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, bold);
      assert.notEqual(stale.status, 'committed-with-snapshot');
      await editor.undo();
      await assert.rejects(async () => {
        const result = await editor.dispatchCommand(
          REPLACE_TEXT_RANGES_COMMAND,
          request({ edits: [{ ...ranges[0], endUnit: 5, text: '' }] }),
        );
        if (result.error) throw Error(result.error);
      }, /InvalidTextPosition/);
      assert.deepEqual(texts(), ['동아리명', '지도교사']);
    } finally {
      editor.dispose?.();
    }
  });
