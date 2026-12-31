import assert from 'node:assert/strict';
import test from 'node:test';
import { measureDisplayRun } from '../../web/preview/text-measurement.mjs';
import { measureCellSqueezeFlow } from '../../web/preview/cell-squeeze-flow.mjs';
import { layoutContent } from '../../web/preview/layout.mjs';
import { nextTextRow } from '../../web/preview/next-text-row.mjs';
import { regionTextFragments } from '../../web/preview/region-text-fragments.mjs';
import { mayBreakBetween } from '../../web/preview/line-break-rules.mjs';
import { hwp5ParagraphGeometry } from '../../web/preview/hwp5-paragraph-geometry.mjs';
import { hwpxParagraphGeometry } from '../../web/preview/hwpx-paragraph-geometry.mjs';

const letters = { latinWord: true, hangulWord: false, condense: 0 };
const words = { latinWord: true, hangulWord: true, condense: 0 };
const measure = (text) => ({ width: [...text].length * 10, height: 20 });
const paragraph = (text, lineBreak) => ({
  section: 0,
  paragraph: 0,
  text,
  label: '',
  editable: true,
  paragraphShape: { spacingFormat: 'hwpx', alignment: 1, ...(lineBreak ? { lineBreak } : {}) },
});

// The three places that break lines have to agree on every one of them.
function lines(text, characters, lineBreak, measureRun = measure, alignment = 1) {
  const p = paragraph(text, lineBreak),
    width = (Math.ceil((characters * 750) / 4 - 1e-9) * 4) / 75;
  p.paragraphShape.alignment = alignment;
  const whole = layoutContent({ format: 'hwpx', paragraphs: [p] }, width, measureRun, 100, {
    documentBody: true,
  }).rows.map((row) => row.text);
  const stepped = [],
    regions = [];
  for (let unit = 0; unit < text.length;) {
    const row = nextTextRow(p, unit, width, measureRun, { minimumTextHeight: 0 });
    stepped.push(row.text);
    unit = row.endUnit;
  }
  for (let unit = 0; unit < text.length;) {
    const line = regionTextFragments(text, unit, [{ x: 0, width }], measureRun, {
      paragraphShape: p.paragraphShape,
    });
    regions.push(line.fragments.map((f) => f.text).join(''));
    unit = line.endUnit;
  }
  assert.deepEqual(stepped, whole, text);
  assert.deepEqual(regions, whole, text);
  return whole;
}

test('어절 단위에서는 줄 끝 수식과 바로 뒤의 한글을 같은 줄로 보낸다', () => {
  const equation = (s, paragraph, unit) => ({
    ...measure(s),
    ...(['◇', '\ufffc'].includes(s)
      ? { inlineEquationUnit: typeof paragraph === 'number' ? paragraph : unit }
      : {}),
  });
  const text = '합은 \ufffc이다.';
  assert.deepEqual(lines(text, 5, words, equation), ['합은 ', '\ufffc이다.']);
  assert.deepEqual(lines(text, 5, letters, equation), ['합은 \ufffc이', '다.']);
  assert.deepEqual(lines(text, 5, words), ['합은 \ufffc', '이다.']);
  assert.deepEqual(lines('합은 \ufffc 이다.', 5, words, equation), ['합은 \ufffc ', '이다.']);
  assert.deepEqual(lines('\ufffc가나다라마', 3, words, equation), ['\ufffc가나', '다라마']);
});

test('공백을 좁혀 수식 어절을 마칠 때 앞 글자와 개체의 전진 폭은 4단위로 센다', () => {
  const text = '\ufffc, \ufffc일 때, \ufffc은 \ufffc의 약수 중 \ufffc을 제외하면 되므로 \ufffc개';
  const spans = [2328, 450, 525, 900, 450, 3339];
  const measured = (s, p, unit) => {
    const at = typeof p === 'number' ? p : unit;
    if (s === '◇' || s === '\ufffc') {
      const index = text.slice(0, at).split('\ufffc').length - 1;
      return { width: (spans[index] + 112) / 75, height: 12, inlineEquationUnit: at };
    }
    return { width: (s === ' ' ? 450 : s === ',' ? 288 : 873) / 75, height: 12 };
  };
  const fit = { ...words, condense: 20 };
  assert.deepEqual(lines(text, 26788 / 750, fit, measured), [text]);
  const split = [text.slice(0, -2), '\ufffc개'];
  assert.deepEqual(lines(text, 26784 / 750, fit, measured), split);
  assert.deepEqual(lines(text, 26788 / 750, words, measured), split);
});

test('a line ends at any syllable, or only between words, as the paragraph says', () => {
  const text = '우리나라 최초로 발사체';
  assert.deepEqual(lines(text, 7, letters), ['우리나라 최초', '로 발사체']);
  assert.deepEqual(lines(text, 7, words), ['우리나라 ', '최초로 발사체']);
  assert.deepEqual(lines(text, 7), lines(text, 7, letters), 'without a setting');
  // A word that no line can hold is cut where the line is full.
  assert.deepEqual(lines('가나다라마바사 아', 4, words), ['가나다라', '마바사 ', '아']);
});

test('a minus sign starts a number while a hyphen can separate two numbers', () => {
  assert.deepEqual(lines('-123,753', 7, letters), ['-123,75', '3']);
  assert.deepEqual(lines('123-4567', 7, letters), ['123-', '4567']);
  assert.deepEqual(lines('-123', 1, letters), ['-', '1', '2', '3']);
});

test('right-aligned pictures in a text box ignore trailing blanks but keep their source units', () => {
  const p = { ...paragraph('\ufffc\ufffc     ', letters), drawingText: { drawingNode: 7 } };
  p.paragraphShape.alignment = 2;
  const right = (q) => nextTextRow(q, 0, 100, measure);
  const result = right(p);
  assert.equal(result.paragraphX, 80);
  assert.equal(result.text, p.text);
  assert.deepEqual(
    result.boundaries.map((b) => b.unit),
    [0, 1, 2, 3, 4, 5, 6, 7],
  );
  assert.equal(right({ ...p, text: '\ufffc\ufffc' }).paragraphX, 80);
  assert.equal(right({ ...p, drawingText: undefined }).paragraphX, 30);
  assert.equal(right({ ...p, text: '\ufffc 문구   ' }).paragraphX, 30);
  assert.equal(
    right({ ...p, paragraphShape: { ...p.paragraphShape, alignment: 1 } }).paragraphX,
    0,
  );
});

test('양쪽 정렬 명조 본문의 끝 공백은 한 칸만 줄 밖에 걸고 나머지는 함께 넘긴다', () => {
  const width = 42520 / 750;
  const glyph = (text) => ({ height: 12, width: text === ' ' ? 6 : 6.6, wrapSpace: text === ' ' });
  const prefix = '='.repeat(27);
  const first = prefix + ' '.repeat(66);
  assert.deepEqual(lines(first, width, letters, glyph, 0), [first]);
  for (const rest of [1, 2, 94]) {
    const end = ' '.repeat(rest);
    assert.deepEqual(lines(first + end, width, letters, glyph, 0), [first, end]);
  }
  const text = first + ' ';
  assert.deepEqual(lines(text, width, letters, glyph, 1), [text]);
  assert.deepEqual(lines(' '.repeat(180), width, letters, glyph, 0), [' '.repeat(180)]);
});

test('a space never begins a line and takes no room at its end', () => {
  assert.deepEqual(lines('가나다라 마바', 4, letters), ['가나다라 ', '마바']);
  assert.deepEqual(lines('가나다라  마바', 4, letters), ['가나다라  ', '마바']);
  assert.deepEqual(lines('          ', 4, letters), ['          '], 'nothing but spaces');
  const [row] = layoutContent(
    { format: 'hwpx', paragraphs: [paragraph('가나다라 마바', letters)] },
    40,
    measure,
    100,
    { documentBody: true },
  ).rows;
  assert.deepEqual([row.boundaries.at(-2).x, row.boundaries.at(-1).x], [40, 50]);
});

test('numbers and Latin words stay whole, and marks stay with what they belong to', () => {
  assert.deepEqual(lines('대상자 4,033명', 6, letters), ['대상자 ', '4,033명']);
  assert.deepEqual(lines('새 driver 시험', 6, letters), ['새 ', 'driver ', '시험']);
  assert.deepEqual(lines('driver', 4, { ...letters, latinWord: false }), ['driv', 'er']);
  assert.deepEqual(lines('하였습니다. 그', 5, letters), ['하였습니', '다. 그']);
  assert.deepEqual(lines('과학기술(정부)', 5, letters), ['과학기술', '(정부)']);
  assert.deepEqual(lines('사회 “정부”', 4, letters), ['사회 ', '“정부”']);
  for (const [before, after, expected] of [
    ['-', 'a', false],
    ['-', '1', true],
    ['a', '-', false],
    ['가', 'a', true],
    ['1', '%', false],
    ['가', '·', true],
    ['가', '‧', false],
    ['가', '\ufffc', true],
    ['가', ' ', false],
  ])
    assert.equal(mayBreakBetween(before, after, letters), expected, before + after);
});

test('spaces give way before a line breaks, each of them by the same share', () => {
  const text = '가 나 다라 마';
  assert.deepEqual(lines(text, 4.5, letters), ['가 나 ', '다라 마']);
  const tight = { ...letters, condense: 50 };
  assert.deepEqual(lines(text, 4.5, tight), ['가 나 다', '라 마']);
  const row = nextTextRow(paragraph('가 나 다라', tight), 0, 45, measure, { minimumTextHeight: 0 });
  assert.equal(row.text, '가 나 다');
  assert.deepEqual(
    row.boundaries.map((point) => point.x),
    [0, 10, 17.5, 27.5, 35, 45],
  );
  // The spaces at the start of the line do not, and a line that is full at the end of a word ends
  // there although a part of the next word would fit.
  assert.deepEqual(lines('  가 나다', 5.4, tight), ['  가 나', '다']);
  assert.deepEqual(lines('가 나 다 라 마 바 사아', 10.5, tight), ['가 나 다 라 마 바 ', '사아']);
});

test('the space after a retained note number gives way as it does after an in-text number', () => {
  const tight = { ...letters, condense: 20 };
  const p = paragraph(' 가나다', tight);
  const source = {
    values: { num: 1, type_known: true },
    format: { raw: ['DIGIT', '', '', ''], type_known: true, supscript: false },
  };
  p.automaticNumberPrefixes = [{ source }];
  const width = 39;
  const [whole] = layoutContent({ format: 'hwpx', paragraphs: [p] }, width, measure, 100, {
    documentBody: true,
  }).rows;
  const first = nextTextRow(p, 0, width, measure, { minimumTextHeight: 0 });
  const mark = nextTextRow(paragraph('\ufffc 가나다', tight), 0, width, measure, {
    minimumTextHeight: 0,
  });
  assert.equal(mark.text, '\ufffc 가나');
  for (const row of [whole, first]) {
    assert.equal(row.text, mark.text.slice(1));
    assert.deepEqual(
      row.boundaries.map((b) => b.x),
      mark.boundaries.slice(1).map((b) => b.x),
    );
    assert.equal(row.startUnit, 0);
  }
  const line = regionTextFragments(p.text, 0, [{ x: 0, width }], measure, {
    numberPrefix: whole.numberPrefix,
    paragraphShape: p.paragraphShape,
  });
  assert.equal(line.endUnit, 3);
  assert.equal(nextTextRow(paragraph(' 가나다', tight), 0, 29, measure).text, ' 가');
});

test('a paragraph set to one line keeps every letter on it and moves them closer', () => {
  const single = { ...letters, singleLine: true };
  const text = '우리나라 최초로 발사체를';
  assert.deepEqual(lines(text, 7, single), [text]);
  assert.deepEqual(lines('우리나라 최초로\n발사체를', 5, single), [
    '우리나라 최초로\n',
    '발사체를',
  ]);
  const [row] = layoutContent(
    { format: 'hwpx', paragraphs: [paragraph(text, single)] },
    70,
    measure,
    100,
    { documentBody: true },
  ).rows;
  assert.equal(row.boundaries.at(-1).x, 70);
  assert.equal(row.boundaries.length, text.length + 1);
  const hwpx = (line_wrap) =>
    hwpxParagraphGeometry({ margins: [], break_settings: { line_wrap } }).lineBreak?.singleLine;
  assert.deepEqual([hwpx('SQUEEZE'), hwpx('BREAK'), hwpx(null)], [true, undefined, undefined]);
  const hwp5 = (secondAttributes) =>
    hwp5ParagraphGeometry({ attributes: 0x180, secondAttributes }).lineBreak.singleLine;
  assert.deepEqual(
    [hwp5(1), hwp5(0x31), hwp5(0x30), hwp5(undefined)],
    [true, true, undefined, undefined],
  );
});

test('both formats say the same, although HWPX names the Hangul setting the other way round', () => {
  const hwp5 = (attributes) => hwp5ParagraphGeometry({ attributes }).lineBreak;
  assert.deepEqual(hwp5(0x180), letters);
  assert.deepEqual(hwp5(0x100), words);
  assert.deepEqual(hwp5((2 << 5) | (1 << 7) | (25 << 9)), {
    latinWord: false,
    hangulWord: false,
    condense: 25,
  });
  assert.equal(hwp5(undefined), undefined, 'an engine that does not tell');
  const hwpx = (latin, hangul, condense) =>
    hwpxParagraphGeometry({
      margins: [],
      condense,
      break_settings: { break_latin_word: latin, break_non_latin_word: hangul },
    }).lineBreak;
  assert.deepEqual(hwpx('KEEP_WORD', 'KEEP_WORD', 0), letters);
  assert.deepEqual(hwpx('KEEP_WORD', 'BREAK_WORD', 0), words);
  assert.deepEqual(hwpx('BREAK_WORD', 'KEEP_WORD', 25), {
    latinWord: false,
    hangulWord: false,
    condense: 25,
  });
  assert.equal(hwpx(null, null, null), undefined);
});

test('줄 맨 앞의 폭 없는 제어 뒤에도 인라인 개체는 단의 전체 폭을 쓴다', () => {
  const width = 48263 / 75;
  const place = (prefix, size = width) =>
    regionTextFragments('\ufffc\ufffc\ufffc', 0, [{ x: 0, width }], (_, unit) =>
      unit === 2
        ? { width: size, height: 30, spacingBasisHeight: 16 }
        : { width: prefix, height: 16 },
    );
  const line = place(0);
  assert.equal(line.endUnit, 3);
  assert.deepEqual(
    line.fragments[0].boundaries.map((p) => p.x),
    [0, 0, 0, width],
  );
  assert.equal(place(0, width + 1 / 75).endUnit, 2);
  assert.equal(place(1, width - 2).endUnit, 2);
});

test('큰 인라인 개체 뒤에 붙은 필드 끝 표식은 새 줄을 만들지 않고 편집 단위를 유지한다', () => {
  const check = (length, expected) => {
    const p = paragraph('\ufffc»', letters);
    p.paragraphShape.spacingFormat = 'hwp5';
    p.sourceOffsets = [
      { at: 0, source: 0 },
      { at: 1, source: 8 },
      { at: 2, source: 8 + length },
    ];
    const glyph = (text) => ({ width: text === '◇' ? 100 : 10 * text.length, height: 20 });
    const whole = layoutContent({ paragraphs: [p] }, 90, glyph, 10, { documentBody: true });
    const step = nextTextRow(p, 0, 90, glyph, { minimumTextHeight: 0 });
    const region = regionTextFragments(
      p.text,
      0,
      [{ x: 0, width: 90 }],
      (s, u) => measureDisplayRun(s, p, u, 'text', glyph),
      { paragraphShape: p.paragraphShape, allowFirstOverflow: true },
    );
    assert.equal(whole.rows[0].endUnit, expected);
    assert.equal(step.endUnit, expected);
    assert.equal(region.endUnit, expected);
    if (expected === 2) {
      assert.equal(whole.rows.length, 1);
      assert.equal(whole.rows[0].text, p.text);
      assert.deepEqual(
        whole.rows[0].boundaries.map((b) => [b.unit, b.x]),
        [
          [0, 0],
          [1, 100],
          [2, 100],
        ],
      );
    } else assert.equal(whole.rows[1].text, '»');
  };
  check(8, 2);
  check(1, 1);
});

test('a column mark keeps its editing unit while the cell squeezes the visible letters', () => {
  const column = { kind: 'column', paragraph: 0, unit: 0, control_node: 9 };
  const run = (text, marker = column) =>
    measureCellSqueezeFlow(
      [
        {
          ...paragraph(text),
          paragraphShape: { spacingFormat: 'hwp5' },
          structuralAnchors: [marker],
        },
      ],
      42,
      measure,
      8,
      true,
    );
  const text = '\ufffc다섯글자씩';
  const before = run(text);
  assert.equal(before?.rows.length, 1);
  const [row] = before.rows;
  assert.equal(row.text, text);
  assert.deepEqual(
    row.boundaries.map((b) => b.unit),
    [0, 1, 2, 3, 4, 5, 6],
  );
  assert.deepEqual(
    row.boundaries.map((b) => b.x),
    [0, 0, 8, 16, 24, 32, 42],
  );
  for (const marker of [
    { ...column, paragraph: 1 },
    { ...column, unit: 1 },
    { ...column, kind: 'picture' },
  ])
    assert.equal(run(text, marker), null);
  assert.equal(run(text + '\ufffc'), null);
  assert.equal(run(text + '\t'), null);
});
