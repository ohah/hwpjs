import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { facingCellBorders } from '../js/cell-facing-edges.mjs';
import { createTableCellAppearanceObserver } from '../js/table-cell-appearance-observation.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'packages/hwpjs/dist/hwpjs.wasm');
const wasmModule = new WebAssembly.Module(wasm);

// table.hwp and table.hwpx hold the same table: two cells over a merged one, and a tall cell.
for (const [name, format] of [
  ['table.hwp', 'hwp5'],
  ['table.hwpx', 'hwpx'],
])
  test(name + ': both cells of an edge hold the line that was chosen for one', async (t) => {
    const reader = createReaderRuntime({ wasmModule });
    t.after(() => reader.dispose?.());
    const url = new URL(`../apps/docs/docs/public/editor/fixtures/${name}`, import.meta.url);
    const bytes = readFileSync(url);
    await reader.request({ kind: 'load', format, bytes });
    const { content } = await reader.request({ kind: 'enable' });
    const [table] = content.tables;
    const at = (row, column) =>
      table.cells.find((cell) => cell.row === row && cell.column === column).listNode;
    const { section, tableNode } = table;
    const style = { style: 'DOUBLE_SLIM', width: 70, color: 0xaa0000 };
    const chosen = [{ section, tableNode, listNode: at(0, 1), edges: 15, ...style }];
    const borders = [...chosen, ...facingCellBorders(table, chosen)];
    assert.equal(borders.length, 2);
    const reply = await reader.request({ kind: 'cell-styles', borders, fills: [] });
    const observe = createTableCellAppearanceObserver(reply.content);
    const line = (row, column, side) => {
      const { edges } = observe({ section, tableNode, listNode: at(row, column) });
      const { style, width, color } = edges[side];
      return { style, width, color };
    };
    const drawn = { style: 'DOUBLE_SLIM', width: 70, color: '#aa0000' };
    assert.deepEqual(line(0, 1, 'left'), drawn);
    assert.deepEqual(line(0, 0, 'right'), drawn);
    // The merged cell below and the tall cell reach past the chosen cell.
    assert.equal(line(1, 0, 'top').style, 'SOLID');
    assert.equal(line(0, 2, 'left').style, 'SOLID');
    assert.equal(line(0, 0, 'left').style, 'SOLID');
  });
