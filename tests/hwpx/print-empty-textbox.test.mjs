import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { createDrawingObservationQuery } from '../../web/preview/drawing-observation.mjs';
import { previewDrawingOutlineLayers } from '../../web/preview/drawing-outline-layers.mjs';
import { printTextboxSources, indexPrintTextboxes } from '../../web/preview/print-textboxes.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));

for (const format of ['hwp5', 'hwpx']) {
  const h5 = format === 'hwp5';
  const fixture = h5 ? 'matrix.hwp' : 'matrix.hwpx';
  const reader = createReaderRuntime({ wasmModule });
  const source = await (async () => {
    try {
      const bytes = await readFile(new URL('fixtures/' + fixture, root));
      return (await reader.request({ kind: 'load', format, bytes })).content;
    } finally {
      await reader.dispose();
    }
  })();
  function expected(content) {
    for (const row of content.drawings) Object.freeze(row);
    return printTextboxSources(content);
  }
  test(
    fixture + ' prints three empty frames in z order and grants no rotation editing rights',
    () => {
      const boxes = expected(source);
      assert.equal(boxes.size, 3);
      const rotated = source.drawings[1];
      assert.equal(rotated.source.rendering.angle, 30);
      assert.notEqual(
        createDrawingObservationQuery(source).get(0, rotated.drawingNode)?.activationSafe,
        true,
      );
      const layout = (h5 ? layoutHwp5PageContent : layoutPageContent)(
        source,
        (t) => t.length * 7,
        20000,
        { documentOutput: true },
      );
      const layers = previewDrawingOutlineLayers(source, layout);
      const { pages } = planPrintRaster(layout, 2, 0, source);
      const index = ({ pages, placed, outlines, rows }) =>
        indexPrintTextboxes(pages, boxes, placed, outlines, rows, layout);
      const scene = {
        pages,
        placed: layout.placedDrawings,
        outlines: layers.front,
        rows: layout.rows,
      };
      const [page] = index(scene);
      assert.deepEqual(
        [...page.outlineParts.values()],
        (h5 ? [27, 20, 13] : [83, 57, 31]).map((n) => '0:' + n + ':outline'),
      );
      assert.equal(page.fills.length, 0);
      assert.equal(page.rows.size, 0);
      assert.equal(page.emptyRows.size, 3);
      for (const row of layout.rows.filter((row) => row.drawingNode !== undefined))
        assert(page.emptyRows.has(row));
      for (const change of [
        (s) => s.outlines.pop(),
        (s) => s.outlines.push(s.outlines[0]),
        (s) => s.placed[0].pageOrdinal++,
        (s) => s.rows.find((r) => r.transform).transform[4]++,
        (s) => s.rows.find((r) => r.transform).listNode++,
        (s) => (s.rows.find((r) => r.transform).text = 'x'),
        (s) => (s.rows[0].text = ''),
        (s) => s.rows[0].pageOrdinal++,
        (s) => (s.pages[0].width = 300),
        (s) => {
          s.placed[0].rectangle.x++;
        },
      ]) {
        const bad = structuredClone(scene);
        bad.outlines.forEach((o, i) => (o.drawing = scene.outlines[i].drawing));
        change(bad);
        assert.throws(() => index(bad), /PrintTextbox/);
      }
    },
  );
  test(
    fixture + ' rejects nonempty, unowned, decorated and inconsistent transformed frames',
    () => {
      for (const change of [
        (c) => (c.paragraphs[2].text = '회전'),
        (c) => (c.paragraphs[2].text = ' '),
        (c) => c.paragraphs[2].drawingText.listNode++,
        (c) => (c.paragraphs[2].automaticNumberPrefixes = [{}]),
        (c) => c.drawings[1].source.rendering.angle++,
        (c) => (c.drawings[1].source.rendering.matrix[1] += 0.1),
        (c) => c.drawings[1].source.rendering_corners[2][1]++,
        (c) => (c.drawings[1].source.stroke.style = 0),
        (c) => (c.drawings[1].source.rendering.flip[0] = true),
        ...(h5
          ? [
              (c) => c.hwp5DrawingLocalTransforms[1].matrix[3]++,
              (c) => c.hwp5DrawingComponents[1].owner_node++,
              (c) => c.hwp5DrawingBodies[1].paragraphs[0]++,
            ]
          : [
              (c) => (c.drawings[1].source.rendering.matrix_error = 'invalid'),
              (c) => c.drawings[1].source.anchor_unit++,
              (c) => c.drawings[1].source.text.node++,
            ]),
      ]) {
        const bad = structuredClone(source);
        change(bad);
        assert.throws(() => expected(bad), /PrintObjectCoverageUnverified:textboxes/);
      }
    },
  );
}
