import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { tableCellBlockPaint } from '../web/preview/table-cell-block.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const read = async (format, bytes) => {
  const reader = createReaderRuntime({ wasmModule });
  const { content, error } = await reader.request({ kind: 'load', format, bytes });
  assert.equal(error, undefined);
  return content;
};
const right = (cell) => cell.column + cell.columnSpan;

for (const [format, name, create] of [
  ['hwp5', 'table-bug.hwp', (bytes) => createExperimentalHwp5Editor(wasm, bytes)],
  [
    'hwpx',
    'table-bug.hwpx',
    async (bytes) => {
      const editor = await createHwpxEditor(wasm);
      editor.open(bytes);
      return editor;
    },
  ],
])
  test(`${format}: 이미 합쳐진 칸이 든 셀 블록을 합친다`, async () => {
    const bytes = readFileSync(
      new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}`, import.meta.url),
    );
    const before = await read(format, new Uint8Array(bytes));
    const text = (content, cell) =>
      cell.paragraphs.map((paragraph) => content.paragraphs[paragraph].text);
    const [table] = before.tables;
    const label = table.cells.find((cell) => text(before, cell).join('') === '동아리원');
    assert.ok(label.rowSpan > 1);
    const next = table.cells.find((cell) => cell.row === label.row && cell.column === right(label));
    const chosen = tableCellBlockPaint({ table, start: label, cell: next, stage: 'extend' }).cells;
    const cells = table.cells.filter((cell) => chosen.has(cell.listNode));
    assert.equal(cells.length, label.rowSpan + 1);

    const editor = await create(new Uint8Array(bytes));
    editor.enableHistoryDefault();
    const rectangle = {
      top: label.row,
      left: label.column,
      bottom: label.row + label.rowSpan,
      right: right(next),
    };
    const outcome = editor.mergeSourceTableCells({
      section: table.section,
      tableNode: table.tableNode,
      expectedRows: table.rows,
      expectedColumns: table.columns,
      ...rectangle,
      binding: editor.sourceTableCellMergeBinding(),
    });
    assert.deepEqual([outcome.error, outcome.application], [undefined, 'applied']);

    const saved = editor.save({ allowStaleLayout: true });
    const after = await read(format, saved.bytes ?? saved);
    const merged = after.tables[0].cells.find(
      (cell) => cell.row === label.row && cell.column === label.column,
    );
    assert.deepEqual(
      [merged.rowSpan, right(merged), merged.width],
      [label.rowSpan, rectangle.right, label.width + next.width],
    );
    assert.equal(after.tables[0].cells.length, table.cells.length - label.rowSpan);
    assert.deepEqual(
      text(after, merged),
      cells.flatMap((cell) => text(before, cell)).filter((line) => line),
    );
  });
