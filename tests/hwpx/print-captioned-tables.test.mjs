import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { matchesHwp5InlineGridOutput } from '../../web/preview/hwp5-inline-grid-output.mjs';
import { projectOpaqueHwp5Tables } from '../../web/preview/hwp5-opaque-table-preview.mjs';
import { withPrintFormulaResults } from '../../web/preview/print-hwp5-formula-results.mjs';
import { displayRunText } from '../../web/preview/text-measurement.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const original = await (async () => {
  try {
    const bytes = await readFile(new URL('fixtures/chart.hwp', root));
    return (await reader.request({ kind: 'load', format: 'hwp5', bytes })).content;
  } finally {
    await reader.dispose();
  }
})();
const measure = (t) => 7 * t.length;
const out = (c) => layoutHwp5PageContent(c, measure, 20000, { documentOutput: true });
test('captioned inline tables must reconstruct every track on their own sheet', () => {
  const preview = layoutHwp5PageContent(original, measure);
  assert.equal(preview.unverifiedTableSources.length, 4);
  assert.throws(() => planPrintRaster(preview), /IncompletePrintLayout/);
  const view = withPrintFormulaResults(original);
  const layout = out(view);
  assert.equal(layout.state, 'paginated', layout.error);
  assert.equal(planPrintRaster(layout).pages.length, 3);
  assert.deepEqual(layout.observedInlineGridSources, preview.unverifiedTableSources);
  assert.equal(layout.boxes.length, 120);
  assert.deepEqual(
    layout.tableCaptionBounds.map((b) => b.pageOrdinal),
    [0, 1, 2, 2],
  );
  assert.ok(original.tables.every((t) => !t.sourceGeometry));
  const { content, unverified } = projectOpaqueHwp5Tables(view);
  for (const change of [
    (c, l, e) => e.pop(),
    (c, l, e) => {
      e[0] = e[1];
    },
    (c, l, e) => {
      e[1].rawTableFlags |= 0x10000000;
    },
    (c) => c.tables[1].sourceCaption.gap++,
    (c) => c.tables[1].hostParagraph++,
    (c) => c.tables[1].cells[2].height--,
    (c) => c.tables[0].cells[0].layoutSource.attributes++,
    (c, l) => l.boxes[36].x++,
    (c, l) => {
      l.boxes[0].pageOrdinal = 1;
    },
    (c, l) => l.tableCaptionBounds[1].captionNode++,
    (c, l) => {
      l.rows.find((r) => r.captionNode).text = 'stale';
    },
    (c, l) =>
      l.rows.splice(
        l.rows.findIndex((r) => r.listNode === 113),
        1,
      ),
    (c, l) => {
      l.rows.find((r) => r.listNode === 113).pageClip = {};
    },
    (c, l) => l.tableAnchors.pop(),
  ]) {
    const args = structuredClone([content, layout, unverified]);
    change(...args);
    assert.equal(matchesHwp5InlineGridOutput(...args), false, String(change));
  }
});

test('stored field delimiters have no ink or advance, and print still needs a verified result', () => {
  const view = withPrintFormulaResults(original);
  assert.equal(original.formulas.length, 13);
  const glyphs = (p) => Array.from(p.text, (t, i) => displayRunText(t, p, i, 'text')).join('');
  const rows = out(view).rows;
  for (const f of original.formulas) {
    const id = f.owner.paragraph;
    const source = original.paragraphs[id];
    const p = view.paragraphs[id];
    assert.equal(p.text, source.text);
    assert.equal(p.sourceOffsets, source.sourceOffsets);
    assert.equal(glyphs(source), f.last_result);
    assert.equal(glyphs(p), f.last_result);
    const row = rows.find((r) => r.paragraph === id);
    assert.equal(row.boundaries[1].x, row.boundaries[0].x);
    assert.equal(row.boundaries.at(-2).x, row.boundaries.at(-1).x);
    assert.equal(row.boundaries.at(-1).x, 7 * f.last_result.length);
  }
  for (const edit of [
    (c) => c.formulas.push(c.formulas[0]),
    (c) => {
      c.formulas[0].last_result = '67.50';
    },
    (c) => {
      c.formulas[0].derived = true;
    },
    (c) => {
      c.formulas[0].owner.paragraph++;
    },
    (c) => {
      c.paragraphs[23].sourceOffsets[1].source--;
    },
    (c) => {
      c.paragraphs[23].sourceOffsets[2].at--;
    },
    (c) => {
      c.formulaErrors.push({ section: 0 });
    },
    (c) => {
      c.formulas.shift();
    },
  ]) {
    const c = structuredClone(original);
    edit(c);
    const display = withPrintFormulaResults(c);
    assert.equal(display.paragraphs[23].printFormulaResult, undefined);
    assert.throws(() => planPrintRaster(out(display)), /IncompletePrintLayout/, String(edit));
  }
  const literal = structuredClone(original);
  delete literal.paragraphs[23].sourceOffsets;
  literal.formulas.shift();
  assert.equal(glyphs(withPrintFormulaResults(literal).paragraphs[23]), '«67.5»');
});
