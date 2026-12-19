import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { previewDrawingOutlineLayers } from '../../web/preview/drawing-outline-layers.mjs';
import { printTextboxSources, indexPrintTextboxes } from '../../web/preview/print-textboxes.mjs';
import { printTextboxGlyphText } from '../../web/preview/print-textbox-caption.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));

for (const format of ['hwp5', 'hwpx']) {
  const h5 = format === 'hwp5';
  const fixture = h5 ? 'multicolumns-layout.hwp' : 'multicolumns-layout.hwpx';
  const reader = createReaderRuntime({ wasmModule });
  const content = await (async () => {
    try {
      const bytes = await readFile(new URL('fixtures/' + fixture, root));
      return (await reader.request({ kind: 'load', format, bytes })).content;
    } finally {
      await reader.dispose();
    }
  })();
  function sources(c) {
    Object.freeze(c.drawings[0]);
    return printTextboxSources(c);
  }
  test(
    fixture + ' keeps both columns, distinguishes wrapped lines and binds every source unit',
    () => {
      const expected = sources(content);
      const layout = (h5 ? layoutHwp5PageContent : layoutPageContent)(
        content,
        (t) => t.length * 7,
        20000,
        { documentOutput: true },
      );
      const { pages } = planPrintRaster(layout, 2, 0, content);
      const layers = previewDrawingOutlineLayers(content, layout);
      const args = {
        pages,
        placed: layout.placedDrawings,
        outlines: layers.front,
        rows: layout.rows,
      };
      const index = ({ pages, placed, outlines, rows }) =>
        indexPrintTextboxes(pages, expected, placed, outlines, rows, layout);
      const [first, last] = index(args);
      assert.equal(first.rows.size, 0);
      assert.equal(last.rows.size, 6);
      assert.equal(last.outlineParts.size, 1);
      assert.equal(last.outlines[0].drawing, content.drawings[0]);
      assert.equal(new Set(Array.from(last.rows.values(), (r) => r.part)).size, 6);
      assert.deepEqual(
        [...last.rows.keys()].map((r) => r.columnOrdinal),
        [0, 0, 0, 1, 1, 1],
      );
      const plain = [];
      for (const [row, receipt] of last.rows) {
        for (let i = 1; i < row.boundaries.length; i++) {
          const start = row.boundaries[i - 1].unit,
            end = row.boundaries[i].unit;
          plain.push(printTextboxGlyphText(receipt, row, start, end));
        }
      }
      assert.equal(plain.join(''), '글 상자 안의 다단' + '글상자 '.repeat(18).trim());
      assert.equal(plain.includes(''), h5);
      for (const change of [
        (s) => s.outlines.pop(),
        (s) => s.placed[0].pageOrdinal--,
        (s) => s.placed[0].rectangle.x++,
        (s) => s.rows.find((r) => r.paragraph === 9 && r.startUnit === 0).boundaries[1].x++,
        (s) => s.rows.push(s.rows.find((r) => r.paragraph === 11)),
        (s) =>
          s.rows.splice(
            s.rows.findIndex((r) => r.paragraph === 11),
            1,
          ),
        (s, r) => r.listNode++,
        (s, r) => r.pageOrdinal--,
        (s, r) => (r.columnOrdinal = 0),
        (s, r) => r.x++,
        (s, r) => (r.pageClip = {}),
        (s, r) => (r.text = 'changed'),
        (s, r) => (r.y += 100),
        (s, r) => r.boundaries.at(-1).unit--,
      ]) {
        const bad = structuredClone(args);
        bad.outlines[0].drawing = content.drawings[0];
        const right = bad.rows.find((r) => r.paragraph === 11 && r.columnOrdinal === 1);
        change(bad, right);
        assert.throws(() => index(bad), /PrintTextboxPaintIncomplete/);
      }
    },
  );
  test(fixture + ' refuses changed control, owner, flow and paint metadata', () => {
    for (const change of [
      (c) => (c.paragraphs[11].text += '\ufffc'),
      (c) => c.paragraphs[10].drawingText.listNode++,
      (c) => c.drawings[0].source.geometry.vertical_offset++,
      (c) => (c.drawings[0].source.stroke.style = 0),
      ...(h5
        ? [
            (c) => c.paragraphs[10].structuralAnchors[0].control_node++,
            (c) => c.paragraphs[10].sourceOffsets[1].source--,
            (c) => (c.columnDisplaySources.find((s) => s.current_paragraph === 10).line_type = 1),
            (c) => (c.columnDisplaySources.find((s) => s.current_paragraph === 10).count = 1),
          ]
        : [
            (c) => c.paragraphFlows[10].column_changes[0].unit++,
            (c) => c.paragraphFlows[11].column_declaration.gap++,
            (c) => c.paragraphFlows[10].column_declaration.owner_node++,
            (c) => (c.drawings[0].source.paint.fill_node = 1),
          ]),
    ]) {
      const copy = structuredClone(content);
      change(copy);
      assert.throws(() => sources(copy), /PrintObjectCoverageUnverified:textboxes/);
    }
  });
}
