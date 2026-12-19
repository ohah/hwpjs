import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { inlinePictureIndex } from '../../web/preview/picture-inline.mjs';
import { paintPictureQuad } from '../../web/preview/picture-quad-paint.mjs';
import { planPrintRaster } from '../../web/preview/print-raster-plan.mjs';
import {
  printHwp5PictureSources,
  verifyPrintPicturePages,
} from '../../web/preview/print-picture-pages.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const control = await (async () => {
  try {
    const bytes = await readFile(new URL('fixtures/latex.hwp', root));
    const { content, error } = await reader.request({ kind: 'load', format: 'hwp5', bytes });
    assert.ok(content, error);
    const [picture] = content.pictures;
    assert.deepEqual([picture.section, picture.pictureNode, picture.recordNode], [0, 24, 25]);
    const image = await reader.request({ kind: 'picture-bytes', section: 0, pictureNode: 24 });
    const png = Buffer.from(image.bytes);
    assert.equal(png.toString('ascii', 12, 16), 'IHDR');
    const bitmap = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
    assert.deepEqual(bitmap, { width: 1028, height: 224 });
    const measure = createPreviewTextMeasure(
      { measureText: (t) => ({ width: t.length * 8 }) },
      createTextStyle(content, '20px sans-serif'),
    );
    const layout = layoutHwp5PageContent(content, measure, 20000, { documentOutput: true });
    const sections = new Set(content.paragraphs.map((p) => p.section));
    assert.equal(sections.size, 1);
    const { pages } = planPrintRaster(layout, 1, sections.values().next().value, content);
    const row = layout.rows.find((r) => r.paragraph === picture.paragraph);
    return { content, picture, bitmap, layout, pages, row };
  } finally {
    await reader.dispose();
  }
})();

function prepare(job) {
  const { content, layout, pages } = job;
  const checks = pages.map(() => []);
  const receipts = verifyPrintPicturePages(
    content,
    pages,
    pages.map(() => ({ front: [], behind: [] })),
    layout,
    () => job.bitmap,
    inlinePictureIndex(content),
    undefined,
    undefined,
    checks,
  );
  assert.deepEqual(
    receipts.flatMap((m) => [...m.keys()]),
    ['0:3:0'],
  );
  assert.equal(checks[0].length, 1);
  return { receipt: receipts[0].get('0:3:0'), check: () => checks[0][0](pages[0]) };
}

test('5.1.0.1 direct body quad draws the entire native image at the one placed marker', () => {
  const { content, picture, row, bitmap } = control;
  assert.deepEqual([...printHwp5PictureSources(content).keys()], ['0:24']);
  const { receipt, check } = prepare(control);
  assert.equal(receipt.row, row);
  assert.equal(receipt.bitmap, bitmap);
  assert.equal(receipt.item.picture, picture);
  const draws = [];
  const ctx = {
    save() {},
    restore() {},
    transform(...args) {
      draws.push(args);
    },
    drawImage(...args) {
      draws.push(args);
    },
  };
  check();
  assert.equal(
    paintPictureQuad(
      ctx,
      bitmap,
      picture,
      receipt.item.paintPlan.corners,
      receipt.placement.origin,
    ),
    true,
  );
  check();
  assert.deepEqual(draws, [
    [52904 / 75, 0, 0, 11528 / 75, row.x, row.y],
    [bitmap, 0, 0, 1028, 224, 0, 0, 1, 1],
  ]);
});

test('the shared attribute admits no centered, fractional, ambiguous or transformed variant', () => {
  for (const change of [
    (c) => (c.version = '5.0.3.0'),
    (c) => (c.paragraphs[3].paragraphShape.alignment = 3),
    (c) => (c.paragraphs[3].text += '_'),
    (c) => c.paragraphs[3].sourceOffsets[1].source--,
    (c) => (c.currentParagraphFlows[3].list_node = 1),
    (c) => (c.currentParagraphFlows[3].page_break = true),
    (c) => (c.paragraphs[3].tableCell = {}),
    (c) => (c.pictures[0].flow.textWrap = 1),
    (c) => (c.hwp5Drawings[0].source.flags = 0x042a6311),
    (c) => c.hwp5Drawings[0].anchor.current_unit++,
    (c) => (c.hwp5Drawings[0].source.outer_margins[2] = 1),
    (c) => (c.hwp5Drawings[0].source.offset_x = 1),
    (c) => c.hwp5DrawingComponents[0].owner_node++,
    (c) => (c.hwp5DrawingLocalTransforms[0].matrix[1] = 1e-12),
    (c) => (c.pictures[0].transform.flip[0] = true),
    (c) => c.hwp5PictureTails.push(c.hwp5PictureTails[0]),
    (c) => (c.hwp5PictureTails[0].image_alpha = c.pictures[0].tailSource.image_alpha = 1),
    (c) => {
      const p = c.pictures[0];
      c.hwp5Pictures[0].source.crop[2] = p.source.crop[2] = p.crop.clip[1] = 77099;
    },
  ]) {
    const job = structuredClone(control);
    const { check } = prepare(job);
    const c = job.content;
    change(c);
    assert.throws(check, /PrintPicturePaintIncomplete:0:24/, String(change));
    assert.throws(
      () => printHwp5PictureSources(c),
      /PrintObjectCoverageUnverified:hwp5Pictures/,
      String(change),
    );
  }
});

test('picture checks bind the body row, sole section, sheet and bitmap through paint', () => {
  for (const change of [
    (j) => j.row.y++,
    (j) => j.row.height++,
    (j) => (j.row.pageClip = {}),
    (j) => j.layout.rows[j.layout.rows.indexOf(j.row) - 1].height++,
    (j) => j.pages[0].width--,
    (j) => j.row.boundaries[1].x--,
    (j) => j.row.pageOrdinal++,
    (j) => j.layout.rows.push({ ...j.row }),
    (j) => (j.layout.pages[0].section = 1),
    (j) => j.content.sectionSources.push(j.content.sectionSources[0]),
    (j) => j.content.paragraphs[0].section++,
    (j) => j.bitmap.width--,
    ({ content: c, picture: p }) => {
      // A coherent explicit reference can map the whole bitmap at a foreign scale.
      c.hwp5Pictures[0].source.crop[2] = p.source.crop[2] = p.crop.clip[1] = 77099;
      c.hwp5PictureTails[0].image_width =
        p.tailSource.image_width =
        p.crop.imageDimensions[0] =
          77099;
    },
  ]) {
    const job = structuredClone(control);
    const { check } = prepare(job);
    check();
    change(job);
    assert.throws(check, /PrintPicturePaintIncomplete:0:24/, String(change));
    assert.throws(() => prepare(job), /PrintPicturePaintIncomplete:0:24/, String(change));
  }
});
