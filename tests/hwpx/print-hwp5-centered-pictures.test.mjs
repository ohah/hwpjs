import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { paintPictureQuad } from '../../web/preview/picture-quad-paint.mjs';
import { inlinePictureIndex } from '../../web/preview/picture-inline.mjs';
import { previewPictureLayers } from '../../web/preview/picture-layers.mjs';
import { indexPrintPageScene } from '../../web/preview/print-page-scene.mjs';
import {
  printHwp5PictureSources,
  verifyPrintPicturePages,
} from '../../web/preview/print-picture-pages.mjs';

const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
const reader = createReaderRuntime({ wasmModule });
const original = await (async () => {
  try {
    const bytes = await readFile(new URL('fixtures/noori.hwp', root));
    const result = await reader.request({ kind: 'load', format: 'hwp5', bytes });
    assert.ok(result.content, result.error);
    return result.content;
  } finally {
    await reader.dispose();
  }
})();

const find = (rows, n) => rows.find((r) => r.pictureNode === n);
const drawing = (c, n) => c.hwp5Drawings.find((d) => d.componentNode === n);
const table = (c, n) => c.tables.find((t) => t.tableNode === n);
const box = (l, n) => l.boxes.find((b) => b.listNode === n);
const row = (l, n) => l.rows.find((r) => r.kind === 'text' && r.paragraph === n);

test('Native direct pictures bind the section opener, both inline lists and the floating list', () => {
  const before = structuredClone(original);
  const sources = printHwp5PictureSources(original);
  assert.deepEqual([...sources.keys()], ['0:13', '0:164', '0:227', '0:235']);
  for (const p of original.pictures) assert.equal(sources.get('0:' + p.pictureNode), p);
  assert.equal(drawing(original, 164).source.current_height, 3244);
  assert.equal(drawing(original, 164).source.height, 3245);
  assert.equal(find(original.pictures, 164).renderingCorners[2][1], 3244.9999999999995);
  assert.deepEqual(original, before);
});

test('the shared inline flag alone does not select the older centered picture profile', async () => {
  for (const name of ['sample-5017.hwp', 'sample-5017-pics.hwp']) {
    const runtime = createReaderRuntime({ wasmModule });
    try {
      const bytes = await readFile(new URL('fixtures/' + name, root));
      const { content, error } = await runtime.request({ kind: 'load', format: 'hwp5', bytes });
      assert.ok(content, error);
      assert.equal(content.version, '5.1.0.1');
      const p = content.pictures.find((p) => p.geometry.treatAsCharacter);
      assert.equal(drawing(content, p.pictureNode).source.flags, 0x042a6311);
      assert.equal(printHwp5PictureSources(content).get('0:' + p.pictureNode), p);
    } finally {
      await runtime.dispose();
    }
  }
});

test('foreign owners, unproved transforms and ambiguous or stale physical sources fail closed', () => {
  for (const change of [
    (c) => drawing(c, 13).anchor.current_unit++,
    (c) =>
      Object.assign(
        c.currentParagraphFlows.find((p) => p.paragraph === 33),
        { host: 'body', top_level: true },
      ),
    (c) => c.paragraphs[0].sourceOffsets[2].source++,
    (c) => c.paragraphs[0].structuralAnchors.reverse(),
    (c) => find(c.pictures, 13).position.relations[1]++,
    (c) => (drawing(c, 164).source.flags ^= 0x4000),
    (c) => (drawing(c, 164).source.component_attributes ^= 0x80000),
    (c) => find(c.pictures, 164).source.points[2][0]++,
    (c) => (find(c.pictures, 235).renderingCorners[2][0] += 1e-8),
    (c) => (c.hwp5DrawingLocalTransforms.find((t) => t.component_node === 235).matrix[1] = 1e-12),
    (c) => c.hwp5DrawingComponents.find((t) => t.component_node === 164).owner_node++,
    (c) => c.hwp5DrawingComponents.find((t) => t.component_node === 164).current_height++,
    (c) => c.hwp5PictureTails.find((t) => t.component_node === 227).picture_node++,
    (c) => find(c.hwp5Pictures, 227).source.owner_node++,
    (c) => find(c.pictures, 227).geometry.horizontalOffset++,
    (c) => c.currentParagraphFlows.find((p) => p.paragraph === 33).parent_node++,
    (c) => (c.paragraphs.find((p) => p.paragraph === 46).currentReference.id = '222'),
    (c) => table(c, 200).anchorSource.current_unit++,
    (c) =>
      table(c, 200)
        .cells.find((b) => b.listNode === 221)
        .paragraphs.push(46),
    (c) => table(c, 157).cells.push({ ...table(c, 157).cells[0], paragraphs: [] }),
    (c) => table(c, 157).layoutSource.inner_margins[0]++,
    (c) => c.hwp5Drawings.push(drawing(c, 235)),
  ]) {
    const c = structuredClone(original);
    change(c);
    assert.throws(
      () => printHwp5PictureSources(c),
      /PrintObjectCoverageUnverified:hwp5Pictures/,
      String(change),
    );
  }
});

// Use the actual decoded dimensions and original fractional source rectangles.
function scene() {
  const content = structuredClone(original);
  const sizes = [
    [1200, 153],
    [127, 45],
    [115, 720],
    [92, 410],
  ];
  const bitmaps = new Map();
  for (const [i, p] of content.pictures.entries()) {
    const [width, height] = sizes[i];
    bitmaps.set(p, { width, height });
  }
  const measure = createPreviewTextMeasure(
    { measureText: (t) => ({ width: t.length * 8 }) },
    createTextStyle(content, '20px sans-serif'),
  );
  const layout = layoutHwp5PageContent(content, measure, 20000, { documentOutput: true });
  assert.equal(layout.state, 'paginated');
  const pages = layout.pages.map(({ ordinal, section, paper }) => ({ ordinal, section, ...paper }));
  const layers = previewPictureLayers(content, layout);
  const { pageScenes: scenes } = indexPrintPageScene(
    pages,
    ['behind', 'front'].map((key) => ({
      key,
      items: layers[key],
      bounds: (item) => item.visualBounds,
    })),
  );
  return { content, layout, pages, scenes, bitmaps, inline: inlinePictureIndex(content) };
}
const control = scene();
function prepare({ content, layout, pages, scenes, bitmaps, inline }) {
  const checks = pages.map(() => []);
  const cells = pages.map(() => new Map());
  const receipts = verifyPrintPicturePages(
    content,
    pages,
    scenes,
    layout,
    (p) => bitmaps.get(p),
    inline,
    undefined,
    cells,
    checks,
  );
  return {
    receipts,
    cells,
    check: () => checks.forEach((list, i) => list.forEach((fn) => fn(pages[i]))),
  };
}
test('body and cell quads retain their exact sheet, placed row and unshifted column', () => {
  const job = structuredClone(control);
  const { receipts, cells, check } = prepare(job);
  const { layout, scenes, bitmaps } = job;
  assert.deepEqual(
    receipts.map((m) => [...m.keys()]),
    [['0:0:2'], ['0:33:0'], ['0:46:0']],
  );
  for (const [i, map] of receipts.entries()) {
    const [receipt] = map.values();
    const { item, placement } = receipt;
    assert.equal(placement.pageOrdinal, i);
    assert.equal(receipt.row, row(layout, item.picture.paragraph));
    assert.equal(receipt.bitmap, bitmaps.get(item.picture));
    assert.equal(placement.origin.x, receipt.row.x + receipt.row.paragraphX);
    assert.equal(placement.origin.y, receipt.row.y);
  }
  const floating = scenes[2].front[0];
  assert.equal(floating.picture.pictureNode, 227);
  assert.equal(floating.x, box(layout, 221).x + 510 / 75 + 6411 / 75);
  assert.notEqual(floating.x, row(layout, 45).x + 6411 / 75);
  assert.equal(cells[2].get(row(layout, 45)).frame, box(layout, 221));
  const draws = [];
  let matrix;
  const ctx = {
    save() {},
    restore() {},
    transform(...m) {
      matrix = m;
    },
    drawImage(bitmap, ...args) {
      draws.push({ bitmap, matrix, args });
    },
  };
  check();
  for (const [i, map] of receipts.entries()) {
    const { item, placement, bitmap } = map.values().next().value;
    assert.equal(
      paintPictureQuad(ctx, bitmap, item.picture, item.paintPlan.corners, placement.origin),
      true,
    );
    if (i === floating.pageOrdinal)
      assert.equal(
        paintPictureQuad(
          ctx,
          bitmaps.get(floating.picture),
          floating.picture,
          floating.paintPlan.corners,
          floating,
        ),
        true,
      );
  }
  check();
  const items = [
    ...receipts.map((m) => m.values().next().value),
    { item: floating, placement: { rectangle: floating } },
  ];
  assert.equal(draws.length, 4);
  for (const [i, { item, placement }] of items.entries()) {
    const { x, y, width, height } = placement.rectangle;
    const bitmap = bitmaps.get(item.picture);
    assert.equal(draws[i].bitmap, bitmap);
    assert.deepEqual(draws[i].matrix, [width, 0, 0, height, x, y]);
    const [left, top, right, bottom] = item.picture.source.crop;
    assert.deepEqual(draws[i].args, [
      left / 75,
      top / 75,
      (right - left) / 75,
      (bottom - top) / 75,
      0,
      0,
      1,
      1,
    ]);
  }
});

test('cell and paper replays reject coherent scene shifts, fragmented rows and conflicting reservations', () => {
  for (const edit of [
    ({ layout: l }) => row(l, 0).paragraphX++,
    ({ layout: l }) => row(l, 33).y++,
    ({ layout: l }) => row(l, 33).boundaries[1].x++,
    ({ layout: l }) => (row(l, 46).listNode = 221),
    ({ layout: l }) => (row(l, 46).transform = [1, 0, 0, 1, 0, 0]),
    ({ layout: l }) => (box(l, 158).continuesAfter = true),
    ({ layout: l }) => (box(l, 229).pageClip = {}),
    ({ layout: l }) => box(l, 221).width--,
    ({ layout: l }) => l.boxes.push({ ...box(l, 158) }),
    ({ layout: l }) => l.rows.push({ ...row(l, 45) }),
    ({ layout: l }) => l.tableAnchors.find((t) => t.tableNode === 157).hostParagraph++,
    ({ layout: l }) => l.pages[0].paper.width++,
    ({ layout: l }) => row(l, 45).paragraphReferenceX++,
    ({ layout: l }) => l.flowPictures.push({ ...l.flowPictures[0], pictureNode: 900 }),
    ({ layout: l }) => row(l, 45).pageOrdinal--,
    ({ layout: l }) => row(l, 33).pageOrdinal--,
    ({ layout: l }) => row(l, 46).paragraphX++,
    ({ layout: l }) => row(l, 45).height++,
    ({ layout: l }) => box(l, 221).height--,
    ({ layout: l }) => (l.flowPictures[0].cell.listNode = 229),
    ({ layout: l }) =>
      l.flowPictures.push({ ...l.flowPictures[0], pictureNode: 235, paragraph: 46 }),
    ({ layout: l, scenes }) => {
      l.flowPictures[0].rectangle.x++;
      scenes[2].front[0].x++;
      scenes[2].front[0].visualBounds.x++;
    },
    ({ scenes }) => scenes[2].front[0].pageOrdinal--,
    ({ scenes }) => (scenes[2].front.length = 0),
    ({ inline }) => inline.get('0:33:0').paintPlan.width++,
    ({ bitmaps }) => bitmaps.clear(),
  ]) {
    const job = structuredClone(control);
    edit(job);
    assert.throws(() => prepare(job), /PrintPicturePaintIncomplete/, String(edit));
  }
});
test('page checks detect stale physical bindings and replacement rows after preparation', () => {
  for (const edit of [
    ({ layout: l }) => (l.rows[l.rows.indexOf(row(l, 33))] = { ...row(l, 33) }),
    ({ layout: l }) => (l.boxes[l.boxes.indexOf(box(l, 229))] = { ...box(l, 229) }),
    ({ layout: l }) => l.flowPictures[0].pageOrdinal--,
    ({ layout: l }) => row(l, 45).x++,
    ({ pages }) => pages[2].x++,
    ({ content: c }) => find(c.pictures, 164).crop.clip[1]++,
    ({ content: c }) => find(c.hwp5Pictures, 164).source.bin_data_id++,
    ({ content: c }) => find(c.pictures, 235).tailSource.effects_flags++,
    ({ content: c }) => c.hwp5PictureTails.find((t) => t.component_node === 227).instance_id++,
    ({ content: c }) => c.hwp5PictureTails.push(c.hwp5PictureTails[0]),
    ({ content: c }) => {
      const p = find(c.pictures, 227);
      p.source.crop[2] = p.crop.clip[1] = find(c.hwp5Pictures, 227).source.crop[2] = 115 * 75;
    },
    ({ scenes }) => scenes[2].front[0].y++,
    ({ content: c }) => drawing(c, 164).anchor.source_unit++,
    ({ content: c }) => (find(c.pictures, 227).caption = {}),
    ({ content: c }) => find(c.pictures, 13).source.bin_data_id++,
    ({ content: c }) =>
      (c.hwp5DrawingLocalTransforms.find((t) => t.component_node === 235).matrix[4] += 1e-10),
    ({ content: c }) => find(c.pictures, 13).recordNode++,
    ({ content: c }) => find(c.pictures, 227).owner.anchorNode++,
    ({ content: c, bitmaps }) => {
      const p = find(c.pictures, 235);
      bitmaps.set(p, { ...bitmaps.get(p) });
    },
  ]) {
    const job = structuredClone(control);
    const { check } = prepare(job);
    check();
    edit(job);
    assert.throws(check, /PrintPicturePaintIncomplete/, String(edit));
  }
});
