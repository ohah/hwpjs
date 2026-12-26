import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';
import { placeEquationOnPage } from '../web/preview/floating-equation.mjs';
import { layoutHwp5PageContent } from '../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../web/preview/page-content-layout.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { rowLeft } from '../web/preview/row-geometry.mjs';

const wasm = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const equation = {
  script: 'x over y',
  width: 12000,
  height: 3600,
  baseLine: 60,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
};
/** A paragraph of eight lines with a formula that hangs from it. */
async function document(format, wrap) {
  const h5 = format === 'hwp5',
    bytes = await createNewDocumentBytes(wasm, format);
  const editor = h5
    ? await createExperimentalHwp5Editor(wasm, bytes)
    : await createHwpxEditor(wasm);
  if (!h5) editor.open(bytes);
  editor.enableHistoryDefault();
  const start = h5 ? 16 : 0;
  editor.replaceParagraphRanges({
    ranges: [{ section: 0, paragraph: h5 ? 0 : 1, startUnit: start, endUnit: start }],
    text: '글이 비켜 가는 문장 '.repeat(40),
  });
  if (h5) {
    const [reference] = editor.currentReferences(0, { count: 1 }).references;
    editor.insertEquation({ reference, start, colorRgb: 0, lineMode: false, ...equation });
  } else {
    const {
      schemaVersion: _,
      expected_text: expectedText,
      ...owner
    } = editor.inlineObjectOwner({ section: 0, paragraph: 1 });
    editor.insertEquation({ ...owner, start, expectedText, ...equation });
  }
  const rewrite = (action, values) => {
    const [site] = editor.equationSites(0);
    const outcome = editor.rewriteSection({
      section: 0,
      node: site.equationNode ?? site.source.node,
      action,
      historyRevision: editor.historyRevision(),
      ...values,
    });
    assert.equal(outcome.error ?? null, null);
  };
  rewrite('stand', { value: 0 });
  rewrite('flow', { value: wrap });
  rewrite('place', { x: 9000, y: 4000 });
  const saved = h5 ? editor.save({ allowStaleLayout: true }).bytes : editor.saveForDisplay();
  editor.close();
  const runtime = createReaderRuntime({ wasmModule: wasm });
  await runtime.request({ kind: 'load', format, bytes: new Uint8Array(saved) });
  return (await runtime.request({ kind: 'enable' })).content;
}
const measure = (text) => ({ width: text === '\ufffc' ? 0 : [...text].length * 10, height: 14 });

for (const format of ['hwpx', 'hwp5'])
  for (const wrap of [0, 1])
    test(`${format}: the text goes ${wrap ? 'above and below' : 'around'} a formula`, async () => {
      const content = await document(format, wrap);
      const [paragraph] = content.paragraphs,
        [frame] = paragraph.floatingEquationFrames;
      assert.deepEqual([frame.place.wrap, frame.place.x, frame.place.y], [wrap, 9000, 4000]);
      const layout = (format === 'hwp5' ? layoutHwp5PageContent : layoutPageContent)(
        content,
        measure,
      );
      assert.equal(layout.state, 'paginated');
      const { unit } = paragraph.equations.find(({ node }) => node === frame.node);
      const size = { width: 160, height: 48, margins: [0, 0, 0, 0] };
      const { x, y } = placeEquationOnPage(content, layout, paragraph, unit, { ...size, ...frame });
      const lines = layout.rows.filter((row) => row.kind === 'text' && row.text.trim());
      const beside = lines.filter((row) => row.y < y + 48 && row.y + 14 > y);
      assert.equal(beside.length > 0, wrap === 0);
      for (const row of beside)
        assert.ok(rowLeft(row) + row.width <= x + 1 || rowLeft(row) >= x + 159, row.text);
      assert.ok(lines.some((row) => row.y + 14 <= y) && lines.some((row) => row.y >= y + 48));
      assert.equal(
        lines
          .map((row) => row.text)
          .join('')
          .replaceAll('\ufffc', '')
          .trim(),
        paragraph.text.replaceAll('\ufffc', '').trim(),
      );
    });
