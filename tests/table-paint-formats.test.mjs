import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { tableBorderPaintIndex } from '../web/preview/table-border-plan.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'packages/hwpjs/dist/hwpjs.wasm');
const wasmModule = new WebAssembly.Module(wasm);

// What each cell draws, in document order: edges, diagonals and fill.
async function cellPaint(name, format, t) {
  const reader = createReaderRuntime({ wasmModule });
  t.after(() => reader.dispose?.());
  const url = new URL(`../apps/docs/docs/public/editor/fixtures/${name}`, import.meta.url);
  const { content } = await reader.request({ kind: 'load', format, bytes: readFileSync(url) });
  const index = tableBorderPaintIndex(content);
  return content.tables.flatMap(({ section, tableNode, cells }) =>
    cells.map(({ listNode }) => {
      const plan = index.cells.get(`${section}:${tableNode}:${listNode}`);
      return JSON.parse(JSON.stringify(plan), (key, value) =>
        typeof value === 'string' && value.startsWith('#') ? value.toLowerCase() : value,
      );
    }),
  );
}

// Hangul saved both files of each pair, so every cell must draw the same.
for (const [name, cells] of [
  ['chart', 120],
  ['noori', 40],
  ['sample-5017', 9],
  ['table-bug', 289],
  ['table-position', 52],
])
  test(name + ': every cell draws the same lines and fill in both formats', async (t) => {
    const hwp = await cellPaint(name + '.hwp', 'hwp5', t);
    const hwpx = await cellPaint(name + '.hwpx', 'hwpx', t);
    assert.equal(hwp.length, cells);
    assert.deepEqual(hwpx, hwp);
  });
