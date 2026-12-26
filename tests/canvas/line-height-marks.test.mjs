import assert from 'node:assert/strict';
import test from 'node:test';
import { paragraphLineAdvance } from '../../web/preview/paragraph-geometry.mjs';
import { attachControlShapes, controlHeight } from '../../web/preview/control-line-height.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';

const px = (units) => units / 75;

test('the space of a percentage counts in steps of 4 units, as saved lines keep it', () => {
  const spacing = (height, value) =>
    Math.round(
      (paragraphLineAdvance(
        { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: value },
        px(height),
        0,
      ) -
        px(height)) *
        75,
    );
  for (const [height, value, saved] of [
    [1400, 145, 632],
    [1500, 145, 676],
    [1500, 163, 944],
    [1000, 160, 600],
    [1550, 160, 928],
    [1250, 170, 872],
    [900, 90, -92],
  ])
    assert.equal(spacing(height, value), saved, `${height} at ${value}%`);
});

const heights = { 1: 1400, 2: 1500, 3: 1000 };
const document = (text, characterRanges, control_shapes) => ({
  characterShapes: Object.entries(heights).map(([id, height]) => ({ id: +id, height })),
  paragraphs: [{ section: 0, paragraph: 0, text, characterRanges }],
  paragraphFlows: [{ section: 0, paragraph: 0, control_shapes }],
});
const fontHeight = (paragraph, unit) =>
  px(
    heights[
      paragraph.characterRanges.find(
        ({ start, end }) => start <= unit && (unit < end || start === end),
      )?.charShapeId
    ] ?? 0,
  );

test('a mark that shows nothing raises only the line it stands in', () => {
  const ranges = [{ start: 0, end: 10, charShapeId: 1 }];
  const [paragraph] = attachControlShapes(
    document('가나다라마바사아자차', ranges, [
      { unit: 6, char_shape_id: 2 },
      { unit: 0, char_shape_id: 3 },
    ]),
  ).paragraphs;
  assert.deepEqual(paragraph.controlShapes, [{ unit: 6, charShapeId: 2 }]);
  assert.equal(controlHeight(fontHeight, paragraph, 0, 5), 0);
  assert.equal(controlHeight(fontHeight, paragraph, 5, 10), px(1500));
  // Behind the last letter it belongs to the last line.
  const [last] = attachControlShapes(
    document('가나', ranges, [{ unit: 2, char_shape_id: 2 }]),
  ).paragraphs;
  assert.equal(controlHeight(fontHeight, last, 0, 2), px(1500));
});

test('the text size at an object knows the mark that ends its paragraph', () => {
  const context = {
    measureText: () => ({ width: 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
  };
  const content = document('\ufffc', [
    { start: 0, end: 1, charShapeId: 1 },
    { start: 1, end: 1, charShapeId: 2 },
  ]);
  const measure = createPreviewTextMeasure(
    context,
    createTextStyle({ ...content, format: 'hwpx' }, '16px serif'),
  );
  const [paragraph] = content.paragraphs;
  const height = (text) => Math.round(measure('', { ...paragraph, text }, 0, 'text').height * 75);
  assert.equal(height('\ufffc'), 1500);
  assert.equal(height('가'), 1400);
});

test('개체로 끝나는 줄의 간격은 문단 끝 글자까지 본 가장 큰 글자를 따른다', async () => {
  const { measureInlineObjectParagraph } =
    await import('../../web/preview/inline-object-paragraph-measurement.mjs');
  const height = (percent) => {
    const paragraph = {
      section: 0,
      paragraph: 0,
      text: '\ufffc',
      paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: percent },
    };
    const measure = (text, _, unit) => ({ width: text.length * 10, height: unit ? 40 : 20 });
    const options = { compactLines: true, compactTerminalAdvance: false };
    const object = { objectNode: 1, width: 30, height: 50 };
    return measureInlineObjectParagraph(paragraph, [object], 200, measure, options).height;
  };
  assert.equal(height(160), 74);
  assert.equal(height(0), 10);
});
