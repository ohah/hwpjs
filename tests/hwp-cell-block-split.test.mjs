import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const bytes = new Uint8Array(
  readFileSync(new URL('../legacy/rust/crates/hwp-core/tests/fixtures/table.hwp', import.meta.url)),
);

for (const [mode, count] of [
  ['each', 8],
  ['merge-then-split', 2],
])
  test(`every cell of a block in HWP is divided in one step (${mode})`, async () => {
    let runtime;
    const send = (kind, more = {}) => runtime.request({ kind, ...more });
    const open = async (file) => {
      runtime = createReaderRuntime({ wasmModule });
      await send('load', { format: 'hwp5', bytes: file });
      return (await send('enable')).content;
    };
    const cells = ({ tables }) => tables[0].cells.length;
    const content = await open(bytes);
    const table = content.tables[0];
    assert.equal(cells(content), 4);
    const { capabilities } = await send('source-table-cell-split-capabilities');
    const answer = await send('source-table-cell-split', {
      request: {
        binding: capabilities.binding,
        section: 0,
        tableNode: table.tableNode,
        expectedRows: table.rows,
        expectedColumns: table.columns,
        top: 0,
        left: 0,
        bottom: table.rows,
        right: table.columns,
        selectedCells: 4,
        splitRows: 1,
        splitColumns: 2,
        mode,
        equalizeRows: true,
      },
    });
    assert.equal(cells(answer.content), count);
    assert.equal(cells((await send('undo')).content), 4, 'one undo takes every division back');
    assert.equal(cells((await send('redo')).content), count);
    const saved = await send('save', { allowStaleLayout: true });
    assert.equal(cells(await open(new Uint8Array(saved.bytes))), count);
  });
