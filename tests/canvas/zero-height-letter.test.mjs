import test from 'node:test';
import assert from 'node:assert/strict';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';

function setup(format, projectionMemo) {
  const content = {
    format,
    characterShapes: [
      { id: 4, height: 1300 },
      { id: 5, height: 0 },
      { id: 6, height: null },
      { id: 7, height: -1 },
    ],
  };
  const ctx = {
    measureText: () => ({ width: 14, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 2 }),
  };
  const font = createTextStyle(content, '16px serif', { projectionMemo });
  return createPreviewTextMeasure(ctx, font, { projectionMemo });
}

const paragraph = {
  text: '앞크기 0뒤',
  characterRanges: [
    { start: 0, end: 1, charShapeId: 4 },
    { start: 1, end: 5, charShapeId: 5 },
    { start: 5, end: 6, charShapeId: 4 },
  ],
};

for (const format of ['hwpx', 'hwp5']) {
  test(
    format + ' body letters of explicit height zero share one position without changing the source',
    () => {
      for (const memo of [false, true]) {
        const measure = setup(format, memo);
        const data = structuredClone(paragraph);
        const sizes = [...data.text].map((char, i) => measure(char, data, i, 'text'));
        assert.deepEqual(
          sizes.map((s) => s.width),
          [14, 0, 0, 0, 0, 14],
        );
        assert.deepEqual(
          sizes.slice(1, 5).map((s) => s.height),
          [0.16, 0.16, 0.16, 0.16],
        );
        assert.equal(sizes[0].height, sizes[5].height);
        assert.deepEqual(data, paragraph);
        assert.ok(measure('크', data, 1, 'number-prefix').width > 0);
        assert.ok(measure('', data, 1, 'text').height > 1);
      }
    },
  );

  test(format + ' zero sizes do not suppress missing sizes, objects or cell text', () => {
    const measure = setup(format, true);
    const body = (text, id = 5) => ({
      text,
      characterRanges: [{ start: 0, end: 1, charShapeId: id }],
    });
    for (const id of [4, 6, 7, 8]) assert.ok(measure('가', body('가', id), 0, 'text').width > 0);
    for (const char of ['\ufffc', '\t']) assert.ok(measure(char, body(char), 0, 'text').width > 0);
    assert.ok(measure('가', { ...body('가'), tableCell: true }, 0, 'text').width > 0);
    assert.ok(measure('가', { ...body('가'), drawingText: true }, 0, 'text').width > 0);
    assert.ok(setup('unknown', true)('가', body('가'), 0, 'text').width > 0);
  });
}
