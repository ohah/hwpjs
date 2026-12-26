// 문단 모양의 "글꼴에 어울리는 줄 높이"가 줄 높이와 글자 자리를 정하는지 봅니다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { hwp5ParagraphGeometry } from '../../web/preview/hwp5-paragraph-geometry.mjs';
import { hwpxParagraphGeometry } from '../../web/preview/hwpx-paragraph-geometry.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { attachRowBaselines, lineItemDescriber } from '../../web/preview/row-baseline.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));
const context = {
  measureText: () => ({ width: 7, actualBoundingBoxAscent: 30, actualBoundingBoxDescent: 9 }),
};
const style = (name) =>
  createTextStyle(
    {
      format: 'hwpx',
      characterShapes: [{ id: 0, height: 1500, bold: false, italic: false }],
      characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
      fontFaces: ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'].flatMap(
        (language) => [
          { language, id: 0, name },
          { language: language.toLowerCase(), id: 0, name },
        ],
      ),
    },
    '16px serif',
  );
const paragraph = (text, paragraphShape) => ({
  section: 0,
  paragraph: 0,
  text,
  characterRanges: [{ start: 0, end: text.length, charShapeId: 0 }],
  paragraphShape,
});

test('the font makes the line higher only where the paragraph asks for it', () => {
  // mel-001.hwpx: letters of 1000 make a line of 1331. 15pt is 20 pixels.
  const height = (name, text, shape) =>
    createPreviewTextMeasure(context, style(name))(text, paragraph(text, shape), 0, 'text').height;
  near(height('맑은 고딕', '가', { fontLineHeight: true }), 26.62);
  near(height('맑은 고딕', '', { fontLineHeight: true }), 26.62);
  near(height('맑은 고딕', '가', {}), 20);
  near(height('한양중고딕', '가', { fontLineHeight: true }), 20);
});

test('the letters of such a line stand on the baseline of the font', () => {
  const own = paragraph('가나', { fontLineHeight: true }),
    row = {
      kind: 'text',
      section: 0,
      paragraph: 0,
      text: '가나',
      startUnit: 0,
      endUnit: 2,
      boundaries: [0, 1, 2].map((unit) => ({ unit, x: unit * 20 })),
      textHeight: 26.62,
    };
  const describe = lineItemDescriber({
    fontAt: style('맑은 고딕'),
    pictures: new Map(),
    forms: new Map(),
    checkBoxes: new Map(),
    charts: new Map(),
  });
  attachRowBaselines({ rows: [row] }, [own], describe);
  // 1.089 of the size below the top of the line, of which the letter takes 0.85.
  near(row.lineItems[0].top, 20 * (1.089 - 0.85));
});

test('both formats say so', () => {
  assert.equal(hwp5ParagraphGeometry({ attributes: 1 << 22 }).fontLineHeight, true);
  assert.equal(hwp5ParagraphGeometry({ attributes: 0 }).fontLineHeight, undefined);
  const hwpx = (font_line_height) =>
    hwpxParagraphGeometry({ margins: [], font_line_height }).fontLineHeight;
  assert.deepEqual([hwpx(true), hwpx(false), hwpx(null)], [true, undefined, undefined]);
});
