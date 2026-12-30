import assert from 'node:assert/strict';
import test from 'node:test';
import { alignTextRow } from '../../web/preview/line-alignment.mjs';
import { documentTextPageFitHeight } from '../../web/preview/document-text-page-fit.mjs';
import { inlineObjectLineAdvance } from '../../web/preview/inline-object-line-advance.mjs';
import { inlineTableHostLeading } from '../../web/preview/inline-table-host-leading.mjs';
import { pictureFlowLine } from '../../web/preview/picture-flow-line.mjs';
import { pictureTextMeasure } from '../../web/preview/picture-text-measurement.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { attachRowBaselines, lineItemDescriber } from '../../web/preview/row-baseline.mjs';
import { measureTableCaption } from '../../web/preview/table-caption-measurement.mjs';

const shapes = (percent) => [
  { spacingFormat: 'hwpx', modernSpacing: { attributes: 0, value: percent } },
  { spacingFormat: 'hwp5', legacySpacingKind: 0, legacySpacing: percent },
];

test('the space below an object is that of the text in its line, in both formats', () => {
  for (const [percent, expected] of [
    [160, 100 + 12],
    [100, 100],
    [60, 100 - 8],
  ])
    for (const shape of shapes(percent)) {
      const at = shape.spacingFormat + percent;
      assert.equal(inlineObjectLineAdvance(shape, 100, 20, 100), expected, at);
      assert.equal(inlineObjectLineAdvance(shape, 100, 20, 100, { terminal: true }), 100, at);
      const host = { section: 0, paragraph: 3, text: '\ufffc', paragraphShape: shape };
      const table = {
        section: 0,
        hostParagraph: 3,
        anchorUnit: 0,
        sourceGeometry: { geometry: { treat_as_character: true } },
      };
      const leading = inlineTableHostLeading(table, host, 100, () => ({ width: 0, height: 20 }));
      assert.equal(leading, expected - 100, at);
      // A table that affects line spacing counts in full: 160% of 100 leaves 60 below it.
      table.sourceGeometry.affect_line_spacing = true;
      assert.equal(
        inlineTableHostLeading(table, host, 100, () => ({ width: 0, height: 20 })),
        percent - 100,
        at,
      );
      table.sourceGeometry.geometry.treat_as_character = false;
      assert.equal(
        inlineTableHostLeading(table, host, 100, () => ({ width: 0, height: 20 })),
        0,
      );
    }
});

test('a form control raises its line, and the space below it only where it is said to', () => {
  // form-01.hwpx: a button 1984 high in text of 1000 makes a line of 1984 and a space of 600.
  const font = Object.assign(() => '10pt serif', { fontHeight: () => 1000 / 75 });
  const paragraph = { section: 0, paragraph: 0, text: '\ufffc' };
  const size = (control) =>
    createPreviewTextMeasure({}, font, { forms: new Map([['0:0:0', control]]) })(
      '\ufffc',
      paragraph,
      0,
      'text',
    );
  const button = { width: 7087 / 75, height: 1984 / 75, affectLineSpacing: false };
  assert.deepEqual(size(button), {
    width: 7087 / 75,
    height: 1984 / 75,
    spacingBasisHeight: 1000 / 75,
  });
  const { height, spacingBasisHeight } = size(button);
  const [shape] = shapes(160);
  const advance = inlineObjectLineAdvance(shape, height, spacingBasisHeight, height);
  assert.ok(Math.abs(advance * 75 - (1984 + 600)) < 1e-9);
  assert.equal(size({ ...button, affectLineSpacing: true }).spacingBasisHeight, undefined);
  assert.equal(size({ ...button, height: 5 }).height, 1000 / 75, 'lower than its text');
});

test('large text makes a high line even where only a picture stands in it', () => {
  // tac-img-02.hwpx: a logo 5102 high in text of 19800 makes a line of 19800 and stands on its
  // baseline, 12493 below the top.
  const fontHeight = () => 19800 / 75;
  const picture = { width: 28346 / 75, height: 5102 / 75 };
  const paragraph = { section: 0, paragraph: 0, text: '\ufffc', characterRanges: [] };
  const measure = pictureTextMeasure(new Map([['0:0:0', picture]]), [], () => ({
    width: 0,
    height: fontHeight(),
  }));
  assert.equal(measure('\ufffc', paragraph, 0, 'text').height, fontHeight());
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 0,
    text: '\ufffc',
    startUnit: 0,
    endUnit: 1,
    textHeight: fontHeight(),
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: picture.width },
    ],
  };
  attachRowBaselines(
    { rows: [row] },
    [paragraph],
    lineItemDescriber({
      fontAt: { fontHeight },
      pictures: new Map([['0:0:0', picture]]),
      forms: new Map(),
      checkBoxes: new Map(),
      charts: new Map(),
    }),
  );
  assert.equal(Math.round(row.lineItems[0].top * 75), 12493);
});

test('text beside an object only has to stay clear of it with what it shows', () => {
  // 156555538: the second line shows 5751 to 7051 and its space goes on to 7831. The table with its
  // margins starts at 7521, and the line stands above it.
  const [paragraphShape] = shapes(160);
  const measure = () => ({ width: 10, height: 1300 / 75 });
  const line = (y) =>
    pictureFlowLine(
      '글',
      0,
      { x: 0, y: y / 75, width: 500, height: 1300 / 75 },
      [
        {
          rectangle: { x: 0, y: 7521 / 75, width: 500, height: 100 },
          flow: { textWrap: 0, textFlow: 0, outsideMargins: [0, 0, 0, 0] },
        },
      ],
      measure,
      paragraphShape,
    );
  const above = line(5751);
  assert.equal(above.fragments.length, 1);
  assert.equal(Math.round(above.height * 75), 2080);
  assert.equal(line(6300).fragments.length, 0, 'its letters would reach into the table');
});

test('a caption ends with its last line, not with the space below it', () => {
  // chart.hwpx: the line of a table is 12787 high, which leaves 1000 for a caption whose only line is
  // 1000 high and has a space of 600 below it.
  const paragraphs = shapes(160).map((paragraphShape, index) => ({
    section: 0,
    paragraph: index,
    text: '표 1',
    paragraphShape: { ...paragraphShape, after: 750 },
    tableCaption: { tableNode: 1, captionNode: 2, listNode: 3 },
  }));
  const measured = (members) =>
    measureTableCaption(
      {
        section: 0,
        tableNode: 1,
        sourceCaption: { caption_node: 2, list_node: 3 },
        captionParagraphs: members.map((p) => p.paragraph),
      },
      members,
      () => ({ width: 5, height: 20 }),
      { width: 200 },
    );
  for (const paragraph of paragraphs) assert.equal(measured([paragraph]).height, 20);
  assert.equal(measured(paragraphs).height, 32 + 5 + 20);
});

test('at the end of a page only what a line shows has to fit', () => {
  for (const paragraphShape of shapes(160)) {
    const row = {
      kind: 'text',
      text: '글',
      textTop: 0,
      textHeight: 20,
      height: 32,
      paragraphShape,
    };
    const at = paragraphShape.spacingFormat;
    assert.equal(documentTextPageFitHeight(row), 20, at);
    assert.equal(
      documentTextPageFitHeight({
        ...row,
        text: '글\ufffc',
        height: 62,
        inlineObjectInkHeight: 50,
      }),
      50,
      at,
    );
    // Without the height of its object a line has to fit as a whole.
    assert.equal(documentTextPageFitHeight({ ...row, text: '글\ufffc' }), null, at);
    assert.equal(documentTextPageFitHeight({ ...row, tableNode: 4 }), null, at);
  }
  assert.equal(
    documentTextPageFitHeight({ kind: 'text', text: '글', textTop: 0, textHeight: 20, height: 32 }),
    null,
  );
});

test('a line filled by narrower spaces ends exactly at its edge', () => {
  const row = (width, condense) => ({
    kind: 'text',
    text: '가 나 다',
    startUnit: 0,
    endUnit: 5,
    width,
    paragraphShape: { alignment: 1, lineBreak: { condense } },
    boundaries: [0, 10, 20, 30, 40, 50].map((x, unit) => ({ unit, x })),
  });
  const xs = (value) => alignTextRow(value).boundaries.map((point) => point.x);
  assert.deepEqual(xs(row(44, 50)), [0, 10, 17, 27, 34, 44]);
  assert.deepEqual(xs(row(50, 50)), [0, 10, 20, 30, 40, 50], 'a line that has room');
  assert.deepEqual(xs(row(44, 0)), [0, 10, 20, 30, 40, 50], 'a paragraph that does not allow it');
});

test('a short inline object with 0% spacing takes no advance before the next line', () => {
  const ink = 2975 / 75;
  for (const shape of shapes(0)) {
    assert.equal(inlineObjectLineAdvance(shape, ink, 44, 44), 0);
    assert.equal(inlineObjectLineAdvance(shape, ink, 44, 44, { terminal: true }), ink);
    assert.equal(inlineObjectLineAdvance(shape, 48, 44, 48), 4);
  }
});
