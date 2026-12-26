import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const source = readFileSync(
  new URL('../legacy/rust/crates/hwp-core/tests/fixtures/noori.hwp', import.meta.url),
);

test('hwp5: a row goes with the memos in its cells, and one undo brings both back', async () => {
  const runtime = createReaderRuntime({ wasmModule });
  await runtime.request({ kind: 'load', format: 'hwp5', bytes: new Uint8Array(source) });
  let { content } = await runtime.request({ kind: 'enable' });
  const cell = content.paragraphs.find((row) => row.tableCell && /^[가-힣]{4}$/.test(row.text));
  const { row: index } = cell.tableCell;
  const { hostParagraph, anchorUnit } = content.tables.find(
    (table) => table.tableNode === cell.tableCell.tableNode,
  );
  const tableOf = ({ tables }) =>
    tables.find((row) => row.hostParagraph === hostParagraph && row.anchorUnit === anchorUnit);
  for (const start of [0, 2]) {
    const { currentReference: reference } = content.paragraphs[cell.paragraph];
    const added = await runtime.request({
      kind: 'insert-control',
      request: { reference, start: start * 9, kind: 'memo', memo: { length: 1 } },
    });
    assert.equal(added.error, undefined);
    ({ content } = added);
  }
  assert.equal(content.hwp5Memos.length, 2);
  const { rows, columns, tableNode } = tableOf(content);
  const deleted = await runtime.request({
    kind: 'source-table-grid',
    section: 0,
    tableNode,
    expectedRows: rows,
    expectedColumns: columns,
    action: 'delete-row',
    index,
    layout: 'observed8',
  });
  assert.equal(deleted.error, undefined);
  assert.equal(deleted.content.hwp5Memos.length, 0);
  assert.equal(tableOf(deleted.content).rows, rows - 1);
  const undone = await runtime.request({ kind: 'undo' });
  assert.equal(undone.content.hwp5Memos.length, 2);
  assert.equal(tableOf(undone.content).rows, rows);
  await runtime.dispose?.();
});
