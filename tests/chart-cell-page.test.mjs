// A chart stands on the page in every table cell and beside a table in the same paragraph.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createPlaceholderPageLayout } from '../web/preview/object-placeholder-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const measure = (text) => ({ width: text.length * 9, height: 40 / 3 });

async function read(bytes) {
  const reader = createReaderRuntime({ wasmModule });
  const reply = await reader.request({ kind: 'load', format: 'hwpx', bytes });
  assert.equal(reply.kind, 'load', reply.error);
  return reply.content;
}

for (const [name, find] of [
  // The rows of this table do not share their column edges.
  ['table-bug', (row) => row.tableCell?.row === 10 && row.tableCell.column === 1],
  ['table-caption', (row) => row.paragraph === 0],
])
  test(`hwpx: ${name} keeps its pages with a chart`, async () => {
    const source = readFileSync(
      new URL(`../legacy/rust/crates/hwp-core/tests/fixtures/${name}.hwpx`, import.meta.url),
    );
    const { paragraph } = (await read(source)).paragraphs.find(find);
    const editor = await createHwpxEditor(wasm);
    editor.open(source);
    editor.enableHistoryDefault();
    const { schemaVersion: _, ...owner } = editor.inlineObjectOwner({
      section: 0,
      paragraph: paragraph + 1,
    });
    const added = editor.createChart({
      target: { ...owner, unit: owner.expected_text.length },
      size: { width: 9000, height: 5400 },
      data: { categories: ['가', '나'], series: [{ name: '값', values: ['1', '2'] }] },
    });
    assert.equal(added.application, 'applied', added.error);
    const layout = createPlaceholderPageLayout()(
      await read(Buffer.from(editor.save())),
      measure,
      20000,
      { wideTables: true, chartDisplay: () => ({ error: 'NoChartDisplay' }) },
    );
    assert.equal(layout.state, 'paginated', layout.error);
    assert.equal(layout.chartWrapReservations.length, 1);
  });
