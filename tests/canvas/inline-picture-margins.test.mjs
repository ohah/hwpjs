import assert from 'node:assert/strict';
import test from 'node:test';
import { inlinePictureIndex } from '../../web/preview/picture-inline.mjs';
import { placePageNumberGlyph } from '../../web/preview/page-number-glyphs.mjs';
import { pictureTextMeasure } from '../../web/preview/picture-text-measurement.mjs';
import { inlinePictureRowPlacement } from '../../web/preview/inline-picture-row-placement.mjs';
import { measureInlinePictureParagraph } from '../../web/preview/inline-picture-paragraph-measurement.mjs';

const paragraph = { section: 0, paragraph: 0, text: '\ufffc' };
const measure = () => ({ width: 8, height: 20 });
const indexed = (outsideMargins) =>
  inlinePictureIndex({
    paragraphs: [paragraph],
    pictures: [
      {
        section: 0,
        paragraph: 0,
        pictureNode: 7,
        anchorUnit: 0,
        state: 'located',
        geometry: {
          treatAsCharacter: true,
          widthRelative: 4,
          heightRelative: 2,
          width: 3000,
          height: 2250,
        },
        crop: { clip: [0, 0, 0, 0] },
        transform: { identity: true },
        flow: { outsideMargins },
      },
    ],
  });
// Left, right, top and bottom: 10, 20, 4 and 8 pixels.
const margins = [750, 1500, 300, 600];

test('a picture in the line takes the room of its outer margins', () => {
  const index = indexed(margins);
  const size = pictureTextMeasure(index, [], measure)('\ufffc', paragraph, 0, 'text');
  assert.deepEqual([size.width, size.height], [70, 42]);
  const flow = measureInlinePictureParagraph(paragraph, index, 200, measure, 10);
  assert.ok(flow.rows[0].height >= 42, String(flow.rows[0].height));
  const plain = pictureTextMeasure(indexed([0, 0, 0, 0]), [], measure);
  const { width, height } = plain('\ufffc', paragraph, 0, 'text');
  assert.deepEqual([width, height], [40, 30]);
});

test('the picture is drawn inside its outer margins', () => {
  const [item] = indexed(margins).values();
  const row = {
    ...paragraph,
    kind: 'text',
    startUnit: 0,
    endUnit: 1,
    x: 100,
    y: 50,
    height: 42,
    textHeight: 42,
    textTop: 0,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 70 },
    ],
  };
  const placed = inlinePictureRowPlacement(item, row, 0);
  assert.equal(placed.state, 'placed');
  assert.deepEqual(placed.rectangle, { x: 110, y: 54, width: 40, height: 30 });
});

test('a formatted page number keeps its letters at the offsets of body objects', () => {
  const wrapped = pictureTextMeasure(
    indexed(margins),
    [{ section: 0, paragraph: 0, anchorUnit: 3 }],
    measure,
  );
  const owner = { ...paragraph, text: '- II -' };
  const page = { ordinal: 0, number: 2, footer: { x: 0, y: 200, width: 160, height: 40 } };
  const { state, glyph } = placePageNumberGlyph(page, 6, owner.text, owner, 0, wrapped);
  assert.equal(state, 'placed');
  assert.equal(glyph.width, 48);
  assert.equal(glyph.x, 112);
  assert.deepEqual(
    glyph.characters.map(({ x }) => x),
    [0, 8, 16, 24, 32, 40],
  );
  assert.equal(wrapped('\ufffc', paragraph, 0, 'text').width, 70);
  assert.equal(wrapped('◇', paragraph, 0, 'text').width, 70);
  assert.equal(wrapped('\ufffc', { ...paragraph, text: 'abc\ufffc' }, 3, 'text').width, 0);
});
