import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createReaderRuntime } from '../../web/preview/reader-runtime.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { inlinePictureIndex } from '../../web/preview/picture-inline.mjs';
import { inlinePictureRowPlacement } from '../../web/preview/inline-picture-row-placement.mjs';
import { attachRowBaselines, lineItemDescriber } from '../../web/preview/row-baseline.mjs';
import { rowItemBox, rowItemsBox, rowVisualHeight } from '../../web/preview/row-geometry.mjs';
import { caretGeometry, rowSelectionRects } from '../../web/preview/text-geometry.mjs';

const near = (actual, expected, message) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${message ?? ''} ${actual} != ${expected}`);
const line = (text, values = {}) => ({
  kind: 'text',
  section: 0,
  paragraph: 0,
  text,
  startUnit: 0,
  endUnit: text.length,
  boundaries: Array.from({ length: text.length + 1 }, (_, unit) => ({ unit, x: unit * 10 })),
  x: 0,
  y: 100,
  width: 500,
  height: 60,
  textTop: 0,
  textHeight: 40,
  editable: true,
  ...values,
});
const attach = (row, items, paragraph = {}) =>
  attachRowBaselines(
    { rows: [row] },
    [{ section: 0, paragraph: 0, text: row.text, ...paragraph }],
    (_, unit) => items[unit],
  ).rows[0];

test('text and a taller picture share the baseline at 85 percent of the line', () => {
  const row = attach(line('가\ufffc나'), {
    0: { height: 20 },
    1: { height: 40 },
    2: { height: 20 },
  });
  near(rowItemBox(row, 0).top, 0.85 * 20);
  assert.deepEqual(rowItemBox(row, 1), { top: 0, height: 40 });
  near(rowItemBox(row, 2).top, 17);
  // The measured line and its extent stay the same.
  assert.equal(row.height, 60);
  assert.deepEqual(rowItemsBox(row), { top: 0, height: 40 });
  assert.equal(rowVisualHeight(row), 60);
});

test('a line of one size, or of one item, has no separate positions', () => {
  const same = attach(line('가나'), { 0: { height: 40 }, 1: { height: 40 } });
  assert.equal(same.lineItems, undefined);
  const single = attach(line('\ufffc'), { 0: { height: 40 } });
  assert.equal(single.lineItems, undefined);
  assert.deepEqual(rowItemBox(single, 0), { top: 0, height: 40 });
  // A reused row must not keep the positions of an earlier style.
  const reused = attach(line('가\ufffc'), { 0: { height: 20 }, 1: { height: 40 } });
  assert.ok(reused.lineItems);
  assert.equal(attach(reused, { 0: { height: 40 }, 1: { height: 40 } }).lineItems, undefined);
  const plain = line('가나');
  attachRowBaselines({ rows: [plain] }, [{ section: 0, paragraph: 0, text: '가나' }], () =>
    assert.fail('a uniform line is not measured again'),
  );
});

test('mixed font sizes, an equation ascent and a paragraph prefix follow the same line', () => {
  const characterRanges = [
    { start: 0, end: 1, charShapeId: 0 },
    { start: 1, end: 2, charShapeId: 1 },
  ];
  const sizes = attach(line('가나'), { 0: { height: 40 }, 1: { height: 10 } }, { characterRanges });
  near(rowItemBox(sizes, 1).top, 0.85 * 30);
  // 4233 units high with a 40 percent baseline, as Hancom stored it.
  const equation = attach(line('가\ufffc', { textHeight: 42.33 }), {
    0: { height: 10 },
    1: { height: 42.33, ascent: 16.93 },
  });
  near(rowItemBox(equation, 0).top, 16.93 - 8.5);
  const prefix = attach(line('\ufffc', { numberPrefix: { height: 10 } }), { 0: { height: 40 } });
  near(rowItemBox(prefix, 'prefix').top, 0.85 * 30);
  assert.deepEqual(rowItemsBox(prefix), { top: 0, height: 40 });
});

test('a tall prefix sets the baseline even when all following text has one style', () => {
  const values = { textHeight: 14, numberPrefix: { height: 14 } };
  const items = [{ height: 13 }, { height: 13 }];
  const single = attach(line('제목', values), items, {
    characterRanges: [{ start: 0, end: 2, charShapeId: 10 }],
  });
  const split = attach(line('제목', values), items, {
    characterRanges: [
      { start: 0, end: 1, charShapeId: 10 },
      { start: 1, end: 2, charShapeId: 10 },
    ],
  });
  near(rowItemBox(single, 0).top, 0.85);
  near(rowItemBox(single, 1).top, 0.85);
  assert.deepEqual(rowItemBox(single, 'prefix'), { top: 0, height: 14 });
  assert.deepEqual(single.lineItems, split.lineItems);
  assert.equal(single.textHeight, 14);
  const same = attach(line('제목', values), [{ height: 14 }, { height: 14 }]);
  assert.equal(same.lineItems, undefined);
});

test('fixed frames stay at the top and no item leaves the line', () => {
  const table = attach(line('가\ufffc', { textHeight: 14, height: 130 }), {
    0: { height: 14 },
    1: { height: 120, fixed: true },
  });
  near(rowItemBox(table, 0).top, 0.85 * 106);
  assert.equal(rowItemBox(table, 1).top, 0);
  assert.deepEqual(rowItemsBox(table), { top: 0, height: 120 });
  const shallow = attach(line('가\ufffc', { textHeight: 20 }), {
    0: { height: 20 },
    1: { height: 20, ascent: 20 },
  });
  assert.equal(shallow.lineItems, undefined);
  const broken = attach(line('가\ufffc'), { 0: { height: NaN }, 1: { height: 40 } });
  assert.equal(broken.lineItems, undefined);
  const hidden = attach(line('가\ufffc'), { 0: { height: 20 }, 1: null });
  assert.equal(hidden.lineItems, undefined);
});

test('text beside a table keeps its place on whichever line of the paragraph the table is', () => {
  const describe = lineItemDescriber({
    fontAt: { fontHeight: () => 14 },
    pictures: new Map(),
    forms: new Map(),
    checkBoxes: new Map(),
    charts: new Map(),
  });
  for (const y of [0, 47]) {
    const row = line('가\ufffc', { textHeight: 14, height: 120 });
    row.inlineTableAnchor = { unit: 1, x: 10, y, width: 200, height: 120 };
    attachRowBaselines({ rows: [row] }, [{ section: 0, paragraph: 0, text: '가\ufffc' }], describe);
    near(rowItemBox(row, 0).top, 0.85 * 106);
    assert.deepEqual(rowItemsBox(row), { top: 0, height: 120 }, 'within its own line');
  }
});

test('the caret and the selection use the size of the text next to an object', () => {
  const row = attach(line('가\ufffc나'), {
    0: { height: 20 },
    1: { height: 40 },
    2: { height: 20 },
  });
  const caret = (unit) => {
    const { y, height } = caretGeometry({ rows: [row] }, { section: 0, paragraph: 0, unit });
    return [y, height];
  };
  for (const unit of [0, 1, 2, 3]) assert.deepEqual(caret(unit), [117, 20], String(unit));
  const point = (unit) => ({ section: 0, paragraph: 0, unit });
  const band = (from, to) =>
    rowSelectionRects(row, 0, point(from), point(to)).map((r) => [r.y, r.height]);
  assert.deepEqual(band(0, 1), [[117, 20]]);
  assert.deepEqual(band(0, 2), [[100, 40]]);
  const objects = attach(line('\ufffc\ufffc'), { 0: { height: 20 }, 1: { height: 40 } });
  const between = caretGeometry({ rows: [objects] }, { section: 0, paragraph: 0, unit: 1 });
  assert.deepEqual([between.y, between.height], [100, 40]);
});

test('an actual document keeps its measured lines and places pictures by the same positions', async () => {
  const root = new URL('../../apps/docs/docs/public/editor/', import.meta.url);
  const wasmModule = await WebAssembly.compile(await readFile(new URL('hwpjs/hwpjs.wasm', root)));
  const reader = createReaderRuntime({ wasmModule });
  try {
    const bytes = await readFile(new URL('fixtures/sample-5017.hwpx', root));
    const { content, error } = await reader.request({ kind: 'load', format: 'hwpx', bytes });
    assert.ok(content, error);
    const fontAt = createTextStyle(content, '20px sans-serif');
    const pictures = inlinePictureIndex(content);
    const measure = createPreviewTextMeasure(
      { measureText: (text) => ({ width: text.length * 7 }) },
      fontAt,
      { pictures },
    );
    const layout = layoutPageContent(content, measure);
    assert.equal(layout.state, 'paginated', layout.error);
    const before = layout.rows.map(({ y, height, textHeight }) => [y, height, textHeight]);
    const none = new Map();
    attachRowBaselines(
      layout,
      content.paragraphs,
      lineItemDescriber({ fontAt, pictures, forms: none, checkBoxes: none, charts: none }),
    );
    assert.deepEqual(
      layout.rows.map(({ y, height, textHeight }) => [y, height, textHeight]),
      before,
    );
    const mixed = layout.rows.filter((row) => row.lineItems);
    assert.ok(mixed.length);
    for (const row of mixed)
      for (const { unit } of row.boundaries.slice(0, -1)) {
        const item = rowItemBox(row, unit);
        assert.ok(item.top >= 0 && item.top + item.height <= rowVisualHeight(row) + 1e-9);
        const picture = pictures.get(`${row.section}:${row.paragraph}:${unit}`);
        if (picture) {
          const placed = inlinePictureRowPlacement(picture, row, 0);
          near(placed.origin.y, row.y + item.top);
        }
      }
  } finally {
    await reader.dispose();
  }
});
