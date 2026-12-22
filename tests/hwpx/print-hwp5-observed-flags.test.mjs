import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import { withPrintFormulaResults } from '../../web/preview/print-hwp5-formula-results.mjs';
import { hasOnlyObservedNeutralTableFlags } from '../../web/preview/hwp5-observed-table-flags.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));

async function withDocument(name, run) {
  const reader = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(new URL(`fixtures/${name}.hwp`, root));
    const result = await reader.request({ kind: 'load', format: 'hwp5', bytes });
    assert.equal(result.kind, 'load', result.error);
    return await run(reader, result.content);
  } finally {
    await reader.dispose();
  }
}
function printed(source, documentOutput = true) {
  const content = withPrintFormulaResults(source);
  const measure = createPreviewTextMeasure(
    { measureText: (text) => ({ width: text.length * 7 }) },
    createTextStyle(content, '20px sans-serif'),
  );
  return layoutHwp5PageContent(content, measure, 20000, { documentOutput });
}

for (const [name, tableNode, flags] of [
  ['noori', 20, 0x0a050b40],
  ['chart', undefined, 0x02000000],
  ['software', 22, 0x02000000],
  ['table-bug', 453, 0x02000000],
])
  test(`${name}.hwp still prints after a cell with observed flags grows`, () =>
    withDocument(name, async (reader, original) => {
      const before = printed(original);
      assert.ok(before.observedInlineGridSources);
      assert.equal(before.observedTableFlagSources, undefined);
      const node = tableNode ?? original.tables[0].tableNode;
      const table = original.tables.find((t) => t.tableNode === node);
      const cell = table.cells[0];
      const enabled = await reader.request({ kind: 'enable' });
      assert.equal(enabled.kind, 'enable', enabled.error);
      const edited = await reader.request({
        kind: 'cell-size',
        section: table.section,
        listNode: cell.listNode,
        width: cell.width,
        height: cell.height + 300,
      });
      assert.ok(edited.content, edited.error);
      const layout = printed(edited.content);
      assert.equal(layout.state, 'paginated', layout.error);
      assert.equal(layout.observedInlineGridSources, undefined);
      assert.equal(layout.unverifiedTableSources, undefined);
      assert.deepEqual(layout.observedTableFlagSources, before.observedInlineGridSources);
      assert.ok(layout.observedTableFlagSources.some((e) => e.unknownTableFlags === flags));
      assert.equal(planPrintRaster(layout).pages.length, layout.pages.length);
      // The screen keeps reporting that these sources are not interpreted.
      const preview = printed(edited.content, false);
      assert.deepEqual(preview.unverifiedTableSources, before.observedInlineGridSources);
      assert.throws(() => planPrintRaster(preview), /IncompletePrintLayout/);
    }));

test('other bits, object tails and unmatched formula results stay out of print', () => {
  const evidence = (unknownTableFlags, extra) => [{ unknownTableFlags, ...extra }];
  const content = { paragraphs: [] };
  const accepts = hasOnlyObservedNeutralTableFlags;
  for (const flags of [0x02000000, 0x0a050b40, 0x0a07ff10])
    assert.equal(accepts(content, evidence(flags)), true);
  for (const flags of [0, 0x20, 0x80, 0x00080000, 0x01000000, 0x12000000, 0x82000000, 1.5, null])
    assert.equal(accepts(content, evidence(flags)), false, String(flags));
  assert.equal(accepts(content, []), false);
  assert.equal(accepts(content, evidence(0x02000000, { objectExtraBytes: 2 })), false);
  assert.equal(
    accepts(content, [...evidence(0x02000000), ...evidence(0x12000000)]),
    false,
    'every table must qualify',
  );
  const number = {
    section: 0,
    paragraph: 3,
    text: '«67.5»',
    tableCell: {},
    sourceOffsets: [{ at: 0, source: 0 }],
  };
  const formulas = [{ section: 0, owner: { paragraph: 3 } }];
  const match = (paragraph, extra) =>
    accepts({ paragraphs: [paragraph], ...extra }, evidence(0x02000000));
  assert.equal(match(number), false);
  assert.equal(match(number, { formulas }), false);
  assert.equal(match({ ...number, printFormulaResult: '67.5' }, { formulas }), true);
  assert.equal(match({ ...number, sourceOffsets: undefined }), true);
  assert.equal(match({ ...number, text: '«link»' }), true);
  assert.equal(accepts({ ...content, formulaErrors: [{}] }, evidence(0x02000000)), false);
});
