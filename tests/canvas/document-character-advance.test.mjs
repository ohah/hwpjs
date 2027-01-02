import assert from 'node:assert/strict';
import test from 'node:test';
import {
  boldRoom,
  documentCharacterAdvance,
} from '../../web/preview/document-character-advance.mjs';
import { canvasGlyphGeometry, paintCanvasGlyph } from '../../web/preview/canvas-glyph-geometry.mjs';
import { createMeasuredFontWidth } from '../../web/preview/measured-font-width.mjs';
import { hftCellSpacing } from '../../web/preview/hft-cell-spacing.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { createFontLanguageResolver } from '../../web/preview/font-language-context.mjs';

const font = (name, metadata) => ({ name, metadata });

test('제어 표식 자체는 기호이고 옆 구두점은 실제 글자의 언어를 잇는다', () => {
  const at = createFontLanguageResolver();
  for (const [text, expected] of [
    ['\ufffc\ufffc[별지]', [5, 5, 0, 0, 0, 0]],
    ['\ufffc(AB)', [5, 1, 1, 1, 1]],
    ['A\ufffc.한\ufffc,', [1, 5, 1, 0, 5, 0]],
    ['\ufffc...', [5, 1, 1, 1]],
    [' \ufffc ', [0, 5, 0]],
    ['★\ufffc[가]', [5, 5, 5, 0, 0]],
    ['𠀀\ufffc\u0301,', [2, 2, 5, 2, 2]],
  ]) {
    for (const units of [expected.keys(), [...expected.keys()].reverse()])
      for (const unit of units) assert.equal(at(text, unit), expected[unit], text);
    assert.equal(at(text, text.length), null);
  }
});

test('숨은 구역·단 표식 앞뒤에서 첫 괄호의 글꼴과 크기·장평·자간 조회가 두 형식에서 같다', () => {
  for (const format of ['hwp5', 'hwpx']) {
    const style = createTextStyle(
      {
        format,
        fontFaces: [
          { language: 'hangul', id: 0, name: '본문' },
          { language: 'symbol', id: 1, name: '기호' },
        ],
        characterFontReferences: [{ id: 9, fontIds: [0, null, null, null, null, 1, null] }],
        characterShapes: [{ id: 9, height: 1200 }],
        characterFontMetrics: [
          {
            id: 9,
            values: {
              ratio: [90, 100, 100, 100, 100, 150, 100],
              relativeSize: [80, 100, 100, 100, 100, 120, 100],
              spacing: [10, 0, 0, 0, 0, -10, 0],
              offset: [0, 0, 0, 0, 0, 0, 0],
            },
          },
        ],
      },
      '16px sans-serif',
      { projectionMemo: true },
    );
    const paragraph = (text) => ({
      text,
      characterRanges: [{ start: 0, end: text.length, charShapeId: 9 }],
    });
    const visible = paragraph('[별지]');
    const prefixed = paragraph('\ufffc\ufffc[별지]');
    assert.equal(style(prefixed, 0), '12pt "기호", sans-serif');
    assert.equal(style(prefixed, 2), '9.6pt "본문", sans-serif');
    assert.equal(style.letterKey(prefixed, 2), style.letterKey(visible, 0));
    assert.equal(style.horizontalScale(prefixed, 2), 0.9);
    assert.equal(style.characterAdvance(prefixed, 2, 'text', 10), 11);
    assert.equal(style(prefixed, 2), style(visible, 0));
  }
});

test('Haansoft Dotum uses a full em for Hangul without overriding other faces or scripts', () => {
  const source = font('Haansoft Dotum');
  assert.equal(documentCharacterAdvance('한', source), 1);
  assert.equal(documentCharacterAdvance('글', font('HCR Dotum')), 0.93);
  assert.equal(documentCharacterAdvance('a', source), null);
  assert.equal(documentCharacterAdvance('글', font(source.name, { substitute: {} })), null);
  assert.equal(
    documentCharacterAdvance('글', font(source.name, { font: { isEmbedded: '1' } })),
    null,
  );
});

test('외부 돋움과 바탕을 함께 쓴 9pt 미주 참조와 미주 번호는 각각의 인쇄 폭을 쓴다', () => {
  const batang = 'Haansoft Batang';
  const dotum = 'Haansoft Dotum';
  for (const format of ['hwpx', 'hwp5']) {
    const measure = (name, embedded = false) => {
      const fontFaces = [name, batang].map((name, index) => ({
        name,
        id: 0,
        language: index ? 'latin' : 'hangul',
      }));
      return createMeasuredFontWidth({
        format,
        fontFaces,
        characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
        fontFaceMetadata: fontFaces.map((face) => ({
          ...face,
          substitute: null,
          ...(format === 'hwpx'
            ? {
                format,
                font: { face: face.name, type: 'TTF', isEmbedded: embedded ? '1' : '0' },
                typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
              }
            : {
                attributes: 0x61,
                defaultName: face.name,
                typeInfo: [2, 3, 6, 0, 0, 1, 1, 1, 1, 1],
              }),
        })),
      });
    };
    const shape = { id: 1, height: 900, bold: true, italic: false };
    const mark = {
      unit: 0,
      kind: format === 'hwpx' ? 'note-reference' : 'hwp5-note-reference',
      source: {
        values: { type_known: true, num: 27 },
        format: { type_known: true, supscript: false, raw: ['DIGIT', '', '문', '）'] },
      },
    };
    const host = { text: '\ufffc양수', automaticNumbers: [mark] };
    const body = { text: ' 답', automaticNumberPrefixes: [mark] };
    const ref = measure(dotum);
    assert.ok(
      Math.abs(ref(shape, host, 0, 'text', '문27）', '6.3pt serif') * 75 - 676 * 3.07) < 1e-6,
    );
    assert.ok(
      Math.abs(
        measure(batang)(shape, body, 0, 'number-prefix', '문27）', '9pt serif') - 12 * 3.04,
      ) < 1e-6,
    );
    assert.equal(ref(shape, { text: '때,' }, 1, 'text', ',', '9pt serif'), 12 * 0.32);
    assert.equal(ref(shape, { text: '은?' }, 1, 'text', '?', '9pt serif'), 12 * 0.55);
    assert.equal(ref(shape, { text: '문27）' }, 0, 'text', '문27）', '6.3pt serif'), null);
    if (format === 'hwp5') {
      const inline = (kind) => ({
        text: '\ufffc 답',
        automaticNumbers: [{ unit: 0, source: mark.source, hwp5Source: { kind } }],
      });
      const width = (kind) =>
        measure(batang)(shape, inline(kind), 0, 'text', '문27）', '9pt serif');
      assert.ok(Math.abs(width(2) - 12 * 3.04) < 1e-6);
      assert.equal(width(0), null);
    }
    if (format === 'hwpx')
      assert.equal(measure(dotum, true)(shape, host, 0, 'text', '문27）', '6.3pt serif'), null);
  }
});

test('Hangul fills the square of its font and a space takes half of it', () => {
  for (const [name, expected] of [
    ['바탕', 1],
    ['휴먼명조', 1],
    ['HY견명조', 1],
    ['함초롬바탕', 0.97],
    ['KoPub돋움체 Light', 0.87],
    ['나눔고딕', 0.89],
    ['나눔명조', null],
  ])
    assert.equal(documentCharacterAdvance('가', font(name)), expected, name);
  assert.equal(
    documentCharacterAdvance('가', font('신명 태고딕', { format: 'hwpx', font: { type: 'HFT' } })),
    1,
  );
  assert.equal(documentCharacterAdvance('가', font('신명 태고딕', { attributes: 2 })), 1);
  assert.equal(documentCharacterAdvance('가', font('신명 태고딕', { attributes: 1 })), null);
  for (const space of [' ', '\u00a0'])
    assert.equal(documentCharacterAdvance(space, font('나눔고딕')), 0.5);
  assert.equal(documentCharacterAdvance('\u2007', font('나눔고딕')), 0.25, 'a fixed space');
  assert.equal(documentCharacterAdvance('가', null), null);
});

test('marks and Latin letters are known only for some fonts', () => {
  const batang = font('바탕');
  for (const [character, expected] of [
    ['ㆍ', 1],
    ['□', 0.86],
    ['○', 1],
    ['「', 1],
    ['①', 1],
    ['｢', 0.5],
    ['·', 0.34],
    ['“', 0.55],
    ['0', 0.595],
    [')', 0.377],
    ['>', 0.665],
    [',', 0.2939],
    ['-', 0.634],
    ['e', 0.599],
    ['…', 1],
    ['∼', 1],
  ])
    assert.equal(documentCharacterAdvance(character, batang), expected, character);
  assert.equal(documentCharacterAdvance('□', font('함초롬바탕')), 0.97);
  assert.equal(documentCharacterAdvance('∼', font('맑은 고딕')), 0.4);
  assert.equal(documentCharacterAdvance('·', font('함초롬바탕')), 0.35);
  assert.equal(documentCharacterAdvance('”', font('한양신명조')), 0.45);
  for (const name of ['굴림체', '바탕체'])
    for (const character of 'W0(')
      assert.equal(documentCharacterAdvance(character, font(name)), 0.5, name);
  assert.equal(documentCharacterAdvance('.', font('바탕체')), 0.48);
  assert.deepEqual(
    [...'0(.'].map((character) => documentCharacterAdvance(character, font('휴먼명조'))),
    [0.52, 0.31, 0.23],
  );
  // Hancom Office's own version of it has wider marks.
  assert.equal(documentCharacterAdvance('(', font('휴먼명조', { attributes: 2 })), 0.4);
  // The installed fonts of one width draw these as wide as a syllable. Hancom Office's own do not.
  assert.equal(documentCharacterAdvance('·', font('돋움체')), 1);
  assert.equal(documentCharacterAdvance('·', font('명조', { attributes: 2 })), 0.35);
  // One name, two fonts: the letters of Hancom Office's own are in another table.
  assert.equal(documentCharacterAdvance('0', font('한양중고딕')), 0.55);
  assert.equal(documentCharacterAdvance('0', font('한양중고딕', { attributes: 2 })), null);
});

test('no letter of a known font is left to the font that a browser puts in its place', () => {
  const ascii = Array.from({ length: 94 }, (_, index) => String.fromCharCode(0x21 + index));
  for (const name of [
    '바탕',
    '맑은 고딕',
    '함초롬바탕',
    '함초롬돋움',
    '돋움',
    '굴림',
    '휴먼명조',
    'HCI Poppy',
    'HY헤드라인M',
    '나눔고딕',
  ])
    for (const character of [...ascii, ...'×±→Ⅱ➊θ'])
      assert.ok(documentCharacterAdvance(character, font(name)) > 0, `${name} ${character}`);
  // They have the shape of a font of the same kind, and the small letters of some a scale.
  const width = (character, name) => documentCharacterAdvance(character, font(name)).toFixed(3);
  assert.deepEqual(
    [width('z', '바탕'), width('Z', '바탕'), width('z', '맑은 고딕'), width('Z', '맑은 고딕')],
    ['0.472', '0.570', '0.527', '0.582'],
  );
  assert.equal(documentCharacterAdvance('A', font('Arial')), null);
});

test('a narrow mark is not stretched over the room of its letter', () => {
  const at = (text, room, natural) => {
    const ctx = { measureText: () => ({ width: natural }) },
      fontAt = { horizontalScale: () => 1, measuredWidth: () => room },
      geometry = canvasGlyphGeometry(ctx, fontAt, {}, 0, 'text', text),
      drawn = [];
    paintCanvasGlyph(
      { save() {}, restore() {}, translate() {}, scale: (x) => drawn.push(['scale', x]) },
      geometry,
      100,
      0,
      (x) => drawn.push(x),
    );
    assert.equal(geometry.width, room);
    return drawn;
  };
  assert.deepEqual(at('「', 60, 20), [140], 'at the right of its room');
  assert.deepEqual(at('」', 60, 20), [100], 'at the left');
  assert.deepEqual(at('·', 60, 20), [120], 'in the middle');
  assert.deepEqual(at('가', 60, 52), [['scale', 60 / 52], 0]);
  assert.deepEqual(at('「', 60, 55), [['scale', 60 / 55], 0]);
});

test('letter spacing is a share of each letter, so a narrow space gives up less of it', () => {
  const content = {
    format: 'hwpx',
    characterShapes: [{ id: 0, height: 1500, bold: false, italic: false }],
    characterFontReferences: [{ id: 0, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
    fontFaces: ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'].flatMap(
      (language) => [
        { language, id: 0, name: '바탕' },
        { language: language.toLowerCase(), id: 0, name: '바탕' },
      ],
    ),
    characterFontMetrics: [
      {
        id: 0,
        values: {
          ratio: Array(7).fill(90),
          spacing: Array(7).fill(-10),
          relativeSize: Array(7).fill(100),
          offset: Array(7).fill(0),
        },
      },
    ],
  };
  const p = { text: '가 나', characterRanges: [{ start: 0, end: 3, charShapeId: 0 }] };
  const context = {
    measureText: () => ({
      width: 7,
      actualBoundingBoxAscent: 30,
      actualBoundingBoxDescent: 9,
    }),
  };
  const measure = createPreviewTextMeasure(context, createTextStyle(content, '16px serif'));
  const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));
  const syllable = measure('가', p, 0, 'text'),
    space = measure(' ', p, 1, 'text');
  // 15pt is 20 pixels, 18 of them after narrowing the letters to 90%.
  near(syllable.width, 18);
  near(syllable.advance, 18 - 1.8);
  near(space.width, 9);
  near(space.advance, 9 - 0.9);
  assert.equal(syllable.height, 20, 'a tall glyph of another font does not raise the line');
});

test('only a bold syllable of a font of Hancom Office itself takes more room', () => {
  const font = (name, type) => ({ name, metadata: { format: 'hwpx', font: { face: name, type } } });
  assert.equal(boldRoom(font('휴먼명조', 'HFT'), '가'), 0.044);
  for (const mark of [' ', 'A', '1', '(', '·'])
    assert.equal(boldRoom(font('휴먼명조', 'HFT'), mark), 0);
  assert.equal(boldRoom(font('휴먼명조', 'TTF'), '가'), 0);
  assert.equal(boldRoom(null, '가'), 0);
});

test('한컴 대체 글꼴의 숫자 폭은 원래 HFT 두 종류에서만 보정한다', () => {
  const measure = (format, name, extra) => {
    const face = { language: 'latin', id: 0 };
    const metadata =
      format === 'hwpx'
        ? { format, font: { face: name, type: 'HFT', isEmbedded: '0' } }
        : { attributes: 66, typeInfo: Array(10).fill(0), substitute: null };
    const width = createMeasuredFontWidth({
      format,
      characterFontReferences: [{ id: 1, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      fontFaces: [{ ...face, name }],
      fontFaceMetadata: [{ ...face, ...metadata, ...extra }],
    });
    return (text) =>
      width({ id: 1, height: 1000, italic: false }, { text }, 0, 'text', text, '10px sans-serif');
  };
  for (const format of ['hwp5', 'hwpx']) {
    const digit = measure(format, '한양중고딕');
    const poppy = measure(format, 'HCI Poppy');
    for (const text of '0123456789') {
      assert.equal(digit(text), 5.5);
      assert.equal(poppy(text), 5.5);
    }
    const units = Array.from('(0.01)', digit).reduce((a, b) => a + b) * 100 * 0.95 * 0.9;
    assert.ok(units > 2096 && units - digit(')') * 100 * 0.95 * 0.9 < 2096);
    assert.equal(measure(format, '한양중고딕', { substitute: {} })('1'), null);
    assert.equal(measure(format, 'HCI Poppy', { substitute: {} })('1'), 4.97);
  }
  assert.equal(
    measure('hwpx', '한양중고딕', { font: { face: '한양중고딕', type: 'HFT', isEmbedded: '1' } })(
      '3',
    ),
    null,
  );
  assert.equal(measure('hwp5', 'HCI Poppy', { attributes: 65 })('3'), 4.97);
});

test('대체 지정이 없는 돋움체의 한글과 숫자 폭은 한컴 인쇄에 맞추고 명시된 글꼴은 유지한다', () => {
  const width = (format, extra = {}, name = '돋움체') => {
    const meta =
      format === 'hwpx'
        ? {
            format,
            font: { face: name, type: 'TTF', isEmbedded: '0', binaryItemIDRef: null },
            typeInfo: { familyType: 'FCAT_GOTHIC', proportion: '9' },
          }
        : { attributes: 97, typeInfo: [2, 11, 6, 9, 0, 1, 1, 1, 1, 1], defaultName: 'DotumChe' };
    const faces = ['hangul', 'latin', 'other', 'symbol'].map((language) => ({
      language,
      id: 1,
      name,
    }));
    const measure = createMeasuredFontWidth({
      format,
      fontFaces: faces,
      characterFontReferences: [{ id: 2, fontIds: Array(7).fill(1) }],
      fontFaceMetadata: faces.map(({ name: _name, ...id }) => ({
        ...id,
        substitute: null,
        ...meta,
        ...extra,
      })),
    });
    return (text) =>
      measure({ id: 2, height: 1200, italic: false }, { text }, 0, 'text', text, '16px sans-serif');
  };
  for (const format of ['hwpx', 'hwp5']) {
    const glyph = width(format);
    assert.equal(glyph('한'), 16 * 0.97);
    assert.equal(glyph('5'), 16 * 0.55);
    assert.equal(glyph('('), 16 * 0.313);
    assert.equal(glyph('.'), 16 * 0.27);
    assert.equal(glyph('·'), 16 * 0.294);
    assert.equal(glyph('a'), 8);
    assert.equal(glyph(' '), 8);
    assert.equal(width(format, { substitute: {} })('한'), 16);
    assert.equal(width(format, { typeInfo: null })('한'), 16);
    assert.equal(width(format, {}, '굴림체')('한'), 16);
  }
  for (const font of [
    { type: 'HFT', isEmbedded: '0' },
    { type: 'TTF', isEmbedded: '1' },
    { type: 'TTF', isEmbedded: '0', binaryItemIDRef: 'font1' },
    { type: 'TTF' },
  ])
    assert.equal(width('hwpx', { font: { face: '돋움체', ...font } })('한'), 16);
  assert.equal(width('hwp5', { attributes: 98 })('한'), 16);
  assert.equal(width('hwp5', { defaultName: 'Other' })('한'), 16);
});

test('신명 중명조의 한글과 구두점은 인쇄 폭을 4단위로 맞춘 다음 자간을 적용한다', () => {
  const name = '신명 중명조';
  const content = (format, ratio, extra, height = 1150, spacing = 0) => {
    const face = { language: 'hangul', id: 0 };
    return {
      format,
      characterShapes: [{ id: 1, height, bold: false, italic: false }],
      characterFontReferences: [{ id: 1, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      characterFontMetrics: [{ id: 1, values: { ratio: [ratio], spacing: [spacing] } }],
      fontFaces: [{ ...face, name }],
      fontFaceMetadata: [
        format === 'hwpx'
          ? { ...face, format, font: { face: name, type: 'HFT', isEmbedded: '0' }, ...extra }
          : {
              ...face,
              attributes: 66,
              typeInfo: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
              substitute: null,
              defaultName: null,
              ...extra,
            },
      ],
    };
  };
  const paragraph = { text: '가. ,()?가', characterRanges: [{ start: 0, end: 8, charShapeId: 1 }] };
  for (const format of ['hwpx', 'hwp5']) {
    for (const [height, ratio, spacing, expected] of [
      [1150, 95, -4, [1012, 336, 524, 336, 336, 336, 572]],
      [1150, 95, -5, [1004, 332, 516, 332, 332, 332, 568]],
      [1150, 100, 0, [1112, 368]],
      [1000, 100, -4, [932]],
      [1000, 95, -11, [820]],
      [1200, 95, -4, [1060]],
    ]) {
      const style = createTextStyle(content(format, ratio, {}, height, spacing), '16px serif');
      const advances = expected.map((_, unit) => {
        const width = style.measuredWidth(paragraph, unit, 'text', paragraph.text[unit]);
        const scaled = width * style.horizontalScale(paragraph, unit);
        return Math.round(style.characterAdvance(paragraph, unit, 'text', scaled) * 75);
      });
      assert.deepEqual(advances, expected, [format, height, ratio, spacing].join(' '));
    }
    const cell = { ...paragraph, tableCell: true };
    const style = createTextStyle(content(format, 95, {}, 1150, -5), '16px serif');
    for (const [unit, width, advance] of [
      [0, 1056, 1004],
      [2, 544, 516],
    ]) {
      const ch = cell.text[unit];
      const scaled =
        style.measuredWidth(cell, unit, 'text', ch) * style.horizontalScale(cell, unit);
      assert.ok(Math.abs(scaled * 75 - width) < 1e-8);
      const spacing = style.cellSpacing(cell, unit, ch, scaled);
      assert.equal(spacing?.preventWidening, true);
      assert.equal(Math.round(spacing.advance * 75), advance);
    }
    for (const [ratio, spacing] of [
      [100, -5],
      [95, 0],
      [95, 5],
    ]) {
      const normal = createTextStyle(content(format, ratio, {}, 1150, spacing), '16px serif');
      assert.equal(normal.cellSpacing(cell, 0, '가', 14)?.preventWidening, undefined);
    }
  }
  const measure = (ratio, extra = {}, text = '글', bold = false, format = 'hwpx') => {
    const width = createMeasuredFontWidth(content(format, ratio, extra));
    return width(
      { id: 1, height: 1150, italic: false, bold },
      { text },
      0,
      'text',
      text,
      '11.5pt serif',
    );
  };
  const unscaled = 1150 / 75;
  const binary = (extra = {}, bold = false) => measure(95, extra, '글', bold, 'hwp5');
  assert.equal(binary(), measure(95));
  assert.equal(binary({}, true), measure(95, {}, '글', true));
  for (const extra of [{ defaultName: 'Other' }, { substitute: {} }, { typeInfo: null }]) {
    assert.ok(Math.abs(binary(extra) - unscaled) < 1e-8);
  }
  assert.equal(binary({ attributes: 65 }), null);
  assert.ok(Math.abs(measure(95) * 0.95 * 75 - 1056) < 1e-8);
  assert.ok(Math.abs(measure(80) * 0.8 * 75 - 888) < 1e-8);
  for (const value of [105, 0, undefined]) assert.ok(Math.abs(measure(value) - unscaled) < 1e-8);
  for (const extra of [
    { substitute: {} },
    { font: { face: name, type: 'HFT', isEmbedded: '1' } },
    { font: { face: name, type: 'HFT', isEmbedded: '0', binaryItemIDRef: 'a' } },
  ])
    assert.ok(Math.abs(measure(95, extra) - unscaled) < 1e-8);
  assert.ok(Math.abs(measure(95, {}, '글', true) - unscaled * 1.044) < 1e-8);
});

test('KoPub 바탕체와 돋움체의 한컴바탕 대체 폭은 외부 TTF의 한글에만 적용한다', () => {
  const info = { familyType: 'FCAT_GOTHIC', proportion: '3' };
  const words = [2, 0, 6, 3, 2, 1, 1, 2, 1, 1];
  const width = (format, name, extra = {}, text = '한') => {
    const face = { language: 'hangul', id: 0, name };
    const metadata =
      format === 'hwpx'
        ? {
            format,
            font: { face: name, type: 'TTF', isEmbedded: '0' },
            substitute: { face: '한컴바탕', type: 'TTF', isEmbedded: '0' },
            typeInfo: info,
          }
        : { attributes: 193, typeInfo: words, substitute: { kind: 1, name: '한컴바탕' } };
    const measure = createMeasuredFontWidth({
      format,
      characterFontReferences: [{ id: 1, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      fontFaces: [face],
      fontFaceMetadata: [{ ...face, ...metadata, ...extra }],
    });
    return measure({ id: 1, height: 1200 }, { text }, 0, 'text', text, '16px serif');
  };
  for (const format of ['hwpx', 'hwp5']) {
    for (const family of ['KoPub돋움체', 'KoPub바탕체']) {
      for (const weight of ['Light', 'Medium', 'Bold']) {
        const name = family + ' ' + weight;
        assert.equal(width(format, name), 15.52);
        assert.equal(width(format, name, {}, ' '), 8);
        const missing =
          format === 'hwpx' ? { typeInfo: null } : { attributes: 129, typeInfo: null };
        const unknown =
          format === 'hwpx' ? { familyType: 'FCAT_UNKNOWN', proportion: '0' } : Array(10).fill(0);
        assert.equal(width(format, name, missing), 15.52);
        assert.equal(width(format, name, { typeInfo: unknown }), 15.52);
        assert.equal(
          width(
            format,
            name,
            format === 'hwp5' ? { substitute: null, attributes: 0x41 } : { substitute: null },
          ),
          family === 'KoPub돋움체' ? 15.52 : 14.88,
        );
      }
    }
    assert.equal(width(format, 'KoPubWorld돋움체 Light'), 13.92);
  }
  const face = 'KoPub돋움체 Light';
  const plain = { face, type: 'TTF', isEmbedded: '0' };
  for (const change of [
    { font: { ...plain, isEmbedded: '1' } },
    { font: { ...plain, binaryItemIDRef: 'img' } },
    { font: { ...plain, face: 'KoPub바탕체 Light' } },
    { substitute: { ...plain, face: '한컴돋움' } },
    { substitute: { ...plain, face: '한컴바탕', binaryItemIDRef: 'embedded' } },
    { substitute: { ...plain, face: '한컴바탕', type: 'HFT' } },
    { typeInfo: { ...info, proportion: '4' } },
  ])
    assert.equal(width('hwpx', face, change), 13.92);
  for (const change of [
    { attributes: 65 },
    { attributes: 129 },
    { typeInfo: null },
    { typeInfo: words.slice(0, 9) },
    { defaultName: '다른 이름' },
    { substitute: { kind: 2, name: '한컴바탕' } },
    { substitute: { kind: 1, name: '한컴돋움' } },
  ])
    assert.equal(width('hwp5', face, change), 13.92);
});

test('휴먼명조의 한글 폭 보정은 한컴에서 대체한 외부 TTF의 분류와 비율을 확인한다', () => {
  const face = { language: 'hangul', id: 0, name: '휴먼명조' };
  const font = { face: face.name, type: 'TTF', isEmbedded: '0' };
  const info = { familyType: 'FCAT_GOTHIC', proportion: '4' };
  const words = [2, 0, 5, 4, 0, 1, 1, 1, 1, 1];
  const width = (format, extra = {}, text = '한', bold = false) => {
    const metadata =
      format === 'hwpx'
        ? { format, font, typeInfo: info }
        : { attributes: 65, typeInfo: words, substitute: null };
    const measure = createMeasuredFontWidth({
      format,
      characterFontReferences: [{ id: 1, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      fontFaces: [face],
      fontFaceMetadata: [{ ...face, ...metadata, ...extra }],
    });
    return measure({ id: 1, height: 1500, bold }, { text }, 0, 'text', text, '20px serif');
  };
  for (const format of ['hwpx', 'hwp5']) {
    assert.equal(width(format), 19.4);
    assert.equal(width(format, {}, '끝', true), 19.4);
    assert.equal(width(format, { substitute: {} }), 20);
    assert.equal(width(format, { typeInfo: null }), 20);
    assert.equal(width(format, {}, ' '), 10);
  }
  for (const change of [
    { font: { ...font, isEmbedded: '1' } },
    { font: { ...font, type: 'HFT' } },
    { font: { ...font, binaryItemIDRef: 'embedded' } },
    { font: { ...font, face: '다른 이름' } },
    { typeInfo: { ...info, proportion: '9' } },
    { typeInfo: { ...info, familyType: 'FCAT_MYUNGJO' } },
  ])
    assert.equal(width('hwpx', change), 20);
  assert.equal(width('hwp5', { attributes: 66 }), 20);
  const repeated = { attributes: 0x61, defaultName: face.name };
  assert.equal(width('hwp5', repeated), width('hwpx'));
  assert.equal(width('hwp5', repeated, '끝', true), width('hwpx', {}, '끝', true));
  for (const change of [
    { defaultName: '원래 이름' },
    { defaultName: '' },
    { defaultName: null },
    { attributes: 0x41 },
    { attributes: 0x62 },
    { typeInfo: [2, 1, 5, 9, 0, 1, 1, 1, 1, 1] },
    { substitute: { kind: 1, name: face.name } },
  ])
    assert.equal(width('hwp5', { ...repeated, ...change }), 20);
  assert.equal(width('hwp5', { typeInfo: words.slice(0, 9) }), 20);
  assert.equal(width('hwp5', { typeInfo: [1, ...words.slice(1)] }), 20);
});

test('대체 글꼴 HCR Batang의 문장부호 폭은 명조와 짝을 이룬 외부 HCI Poppy에만 적용한다', () => {
  for (const format of ['hwpx', 'hwp5']) {
    const latin = { language: 'latin', id: 0, name: 'HCI Poppy' };
    const font = { face: latin.name, type: 'HFT', isEmbedded: '0' };
    const metadata =
      format === 'hwpx'
        ? { format, font }
        : { attributes: 66, typeInfo: Array(10).fill(0), substitute: null };
    const measure = (syllables, extra = {}) => {
      const width = createMeasuredFontWidth({
        format,
        fontFaces: [{ language: 'hangul', id: 1, name: syllables }, latin],
        fontFaceMetadata: [{ ...latin, ...metadata, ...extra }],
        characterFontReferences: [{ id: 7, fontIds: [1, 0, 0, 0, 0, 0, 0] }],
      });
      return (mark) =>
        width({ id: 7, height: 1500 }, { text: '1' + mark }, 1, 'text', mark, '20px serif');
    };
    const plain = measure('휴먼명조');
    for (const mark of '.,()') assert.equal(plain(mark), 6.4);
    assert.equal(measure('휴먼고딕')('.'), 0.28 * 20);
    assert.equal(measure('휴먼명조', { substitute: {} })('.'), 0.28 * 20);
    if (format === 'hwpx')
      assert.equal(measure('휴먼명조', { font: { ...font, isEmbedded: '1' } })('.'), 0.28 * 20);
  }
});

test('외부 굴림의 별표는 본문과 셀에서 굵기에 관계없이 네 단위로 반올림한다', () => {
  const face = { language: 'latin', id: 0, name: '굴림' };
  const font = { type: 'TTF', face: face.name, isEmbedded: '0' };
  const typeInfo = { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' };
  const create = (format, extra = {}) =>
    createMeasuredFontWidth({
      format,
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      characterFontMetrics: [
        { id: 1, values: { ratio: Array(7).fill(100), spacing: Array(7).fill(0) } },
      ],
      fontFaces: [face],
      fontFaceMetadata: [
        {
          ...face,
          format,
          substitute: null,
          ...(format === 'hwpx'
            ? { font, typeInfo }
            : { attributes: 0x41, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] }),
          ...extra,
        },
      ],
    });
  const width = (measure, height, bold, tableCell) =>
    measure(
      { id: 1, height, bold, italic: false },
      { text: '**', tableCell },
      0,
      'text',
      '*',
      String(height / 75) + 'px sans-serif',
    );
  for (const format of ['hwpx', 'hwp5']) {
    const measure = create(format);
    for (const [height, advance] of [
      [900, 448],
      [1000, 500],
      [1100, 548],
      [1200, 596],
      [1300, 648],
      [1400, 696],
    ])
      for (const bold of [true, false])
        for (const cell of [undefined, { tableNode: 3, listNode: 5 }])
          assert.equal(width(measure, height, bold, cell), advance / 75);
  }
  for (const measure of [
    create('hwpx', { font: { ...font, isEmbedded: '1' } }),
    create('hwpx', { typeInfo: { ...typeInfo, proportion: '9' } }),
    create('hwp5', { substitute: { kind: 1, name: '다른 글꼴' } }),
    create('hwp5', { attributes: 0x61, defaultName: 'Gulim' }),
  ])
    assert.notEqual(width(measure, 1200, true, {}), 596 / 75);
});

test('외부 한컴돋움의 별표 폭은 같은 이름의 내장 글꼴이나 대체 글꼴에 옮기지 않는다', () => {
  const face = { language: 'latin', id: 0, name: '한컴돋움' };
  const font = { type: 'TTF', face: face.name, isEmbedded: '0' };
  const typeInfo = { familyType: 'FCAT_GOTHIC', proportion: '0' };
  const width = (extra = {}, text = '*') => {
    const measure = createMeasuredFontWidth({
      format: 'hwpx',
      characterFontReferences: [{ id: 1, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      fontFaces: [face],
      fontFaceMetadata: [{ ...face, format: 'hwpx', font, typeInfo, ...extra }],
    });
    return measure({ id: 1, height: 1200 }, { text }, 0, 'text', text, '16px serif');
  };
  const binary = (extra = {}) =>
    createMeasuredFontWidth({
      format: 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaces: [face],
      fontFaceMetadata: [
        {
          ...face,
          attributes: 0x41,
          substitute: null,
          defaultName: null,
          typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1],
          ...extra,
        },
      ],
    })({ id: 1, height: 1200 }, { text: '*' }, 0, 'text', '*', '16px serif');
  assert.equal(binary(), 16 * 0.583);
  for (const extra of [
    { attributes: 0x61 },
    { defaultName: '다른 이름' },
    { substitute: { kind: 1, name: '한컴돋움' } },
    { typeInfo: [2, 0, 6, 9, 0, 1, 1, 1, 1, 1] },
    { typeInfo: null },
  ])
    assert.notEqual(binary(extra), 16 * 0.583);
  assert.equal(width(), 16 * 0.583);
  assert.equal(width({}, ' '), 8);
  for (const extra of [
    { font: { ...font, type: 'HFT' } },
    { font: { ...font, isEmbedded: '1' } },
    { font: { ...font, binaryItemIDRef: 'font1' } },
    { substitute: {} },
    { typeInfo: null },
    { typeInfo: { ...typeInfo, proportion: '4' } },
  ])
    assert.notEqual(width(extra), 16 * 0.583);
});

test('대체 글꼴이 없는 외부 KoPub돋움체의 한글과 영문을 인쇄 폭으로 배치한다', () => {
  const name = 'KoPub돋움체 Light';
  const font = { face: name, type: 'TTF', isEmbedded: '0' };
  const hwpx = {
    format: 'hwpx',
    font,
    typeInfo: { familyType: 'FCAT_GOTHIC', proportion: '3' },
    substitute: null,
  };
  const hwp5 = { attributes: 65, typeInfo: [2, 0, 6, 3, 2, 1, 1, 2, 1, 1], substitute: null };
  const width = (format, metadata, text, latin = name) => {
    const fontFaces = [
      { language: 'hangul', id: 0, name },
      { language: 'latin', id: 0, name: latin },
    ];
    const measure = createMeasuredFontWidth({
      format,
      fontFaces,
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...metadata })),
    });
    return measure({ id: 1, height: 1200 }, { text }, 0, 'text', text, '16px serif');
  };
  for (const [format, meta] of Object.entries({ hwpx, hwp5 })) {
    for (const [ch, em] of [
      ['한', 0.97],
      [' ', 0.5],
      ['A', 0.654],
      ['n', 0.595],
      ['1', 0.55],
      ['.', 0.27],
      ['%', 0.853],
    ])
      assert.equal(width(format, meta, ch), 16 * em, ch);
    assert.equal(width(format, meta, 'A', '돋움체'), 8);
    assert.equal(width(format, { ...meta, defaultName: 'Other' }, '한'), 13.92);
    assert.equal(width(format, { ...meta, typeInfo: null }, '한'), 13.92);
  }
  for (const alter of [
    { isEmbedded: '1' },
    { binaryItemIDRef: 'font1' },
    { face: 'KoPubWorld돋움체 Light' },
  ])
    assert.equal(width('hwpx', { ...hwpx, font: { ...font, ...alter } }, '한'), 13.92);
  assert.equal(width('hwpx', { ...hwpx, font: { ...font, type: 'HFT' } }, '한'), 16);
  assert.equal(width('hwp5', { ...hwp5, attributes: 193 }, '한'), 13.92);
});

function cellMeasure(face, metadata, { text = 'P', height = 1200, ratio = 98, spacing = -5 } = {}) {
  const content = {
    format: metadata.format ?? 'hwp5',
    characterShapes: [{ id: 0, height, bold: false, italic: false }],
    characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
    fontFaces: [face],
    fontFaceMetadata: [{ ...face, substitute: null, ...metadata }],
    characterFontMetrics: [
      {
        id: 0,
        values: {
          ratio: Array(7).fill(ratio),
          spacing: Array(7).fill(spacing),
          relativeSize: Array(7).fill(100),
          offset: Array(7).fill(0),
        },
      },
    ],
  };
  const context = {
    measureText: () => ({ width: 7, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 2 }),
  };
  const measure = createPreviewTextMeasure(context, createTextStyle(content, '16px serif'));
  const p = { text, characterRanges: [{ start: 0, end: 1, charShapeId: 0 }] };

  return {
    cell: measure(text, { ...p, tableCell: true }, 0, 'text'),
    body: measure(text, p, 0, 'text'),
  };
}

test('저장 높이에 표를 맞출 때 실측한 KoPub돋움체 영문의 폭과 자간을 지킨다', () => {
  const face = { language: 'latin', id: 0, name: 'KoPub돋움체 Light' };
  const { cell, body } = cellMeasure(face, {
    attributes: 0x41,
    typeInfo: [2, 0, 6, 3, 2, 1, 1, 2, 1, 1],
  });
  assert.equal(cell.fitGlyph, true);
  assert.ok(Math.abs(cell.width - 16 * 0.66 * 0.98) < 1e-9);
  assert.ok(Math.abs(cell.advance - cell.width * 0.95) < 1e-9);
  assert.equal(body.fitGlyph, undefined);
  assert.equal(body.width, cell.width);
  assert.equal(body.advance, cell.advance);
});

test('HYSinMyeongJo-Medium 외부 TTF는 함초롬돋움으로 인쇄된 본문 폭을 쓴다', () => {
  const name = 'HYSinMyeongJo-Medium';
  const font = { face: name, type: 'TTF', isEmbedded: '0' };
  const typeInfo = { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' };
  const xml = { format: 'hwpx', font, typeInfo };
  const binary = { attributes: 0x41, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] };
  const measure = (metadata, text) => {
    const face = { language: text === '로' || text === ' ' ? 'hangul' : 'latin', id: 0, name };
    return cellMeasure(face, metadata, { text, ratio: 100, spacing: 0 }).body.width;
  };
  for (const metadata of [xml, binary]) {
    assert.equal(measure(metadata, '로'), 16 * 0.97);
    assert.equal(measure(metadata, 'd'), 16 * 0.578);
    assert.equal(measure(metadata, ' '), 8);
  }
  for (const meta of [
    { ...xml, font: { ...font, isEmbedded: '1' } },
    { ...xml, font: { ...font, binaryItemIDRef: 'f1' } },
    { ...xml, font: { ...font, type: 'HFT' } },
    { ...xml, typeInfo: { ...typeInfo, proportion: '4' } },
    { ...binary, attributes: 0x61, defaultName: 'Other' },
    { ...binary, substitute: { name: 'Other' } },
  ])
    assert.notEqual(measure(meta, '로'), 16 * 0.97);
});

test('굴림체의 외부 고정폭 TTF는 한컴 인쇄의 영문 폭을 저장 높이 보정에서도 유지한다', () => {
  const face = { language: 'latin', id: 0, name: '굴림체' };
  const hwpx = {
    format: 'hwpx',
    font: { face: face.name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '9' },
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 6, 9, 0, 1, 1, 1, 1, 1] };
  const named = {
    attributes: 0x61,
    typeInfo: [2, 11, 6, 9, 0, 1, 1, 1, 1, 1],
    defaultName: 'GulimChe',
  };
  for (const metadata of [hwpx, hwp5, named]) {
    const { cell, body } = cellMeasure(face, metadata);
    assert.equal(cell.fitGlyph, true);
    assert.equal(body.fitGlyph, undefined);
    assert.equal(cell.width, body.width);
    assert.ok(Math.abs(cell.width * 75 - 776) < 1e-7);
    assert.ok(Math.abs(cell.advance - cell.width * 0.95) < 1e-7);
  }
  for (const meta of [
    { ...hwpx, substitute: { face: 'Other' } },
    { ...hwpx, font: { ...hwpx.font, isEmbedded: '1' } },
    { ...hwp5, typeInfo: [2, 0, 6, 4, 2, 2, 2, 2, 2, 4] },
    { ...named, defaultName: 'Gulim' },
    { ...named, attributes: 0xe1 },
    { ...named, substitute: { name: '바탕' } },
    { ...named, typeInfo: [2, 11, 6, 4, 2, 2, 2, 2, 2, 4] },
    { ...named, typeInfo: [2, 3, 6, 9, 0, 1, 1, 1, 1, 1] },
  ])
    assert.equal(cellMeasure(face, meta).cell.fitGlyph, undefined);
});

test('굴림체 셀은 음수 자간에서도 끝 글자의 인쇄 폭을 확보한다', () => {
  const face = { language: 'hangul', id: 0, name: '굴림체' };
  const metadata = { attributes: 0x41, typeInfo: [2, 0, 6, 9, 0, 1, 1, 1, 1, 1] };
  for (const spacing of [0, -10]) {
    const { body, cell } = cellMeasure(face, metadata, {
      text: '차',
      height: 1000,
      ratio: 100,
      spacing,
    });
    assert.ok(Math.abs(body.width * 75 - 970) < 1e-6);
    assert.ok(Math.abs(cell.width * 75 - 972) < 1e-6);
    assert.equal(cell.fitGlyph, true);
    assert.equal(cell.preventWidening, true);
    assert.ok(Math.abs((cell.advance ?? cell.width) * 75 - 972 * (1 + spacing / 100)) < 1e-6);
    if (!spacing) assert.ok(7 * cell.width * 75 > 6792);
  }
});

test('굴림 9pt 결재 셀은 한글과 날짜가 포함된 한 줄의 폭을 유지한다', () => {
  const name = '굴림';
  const xml = {
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
  };
  const bin = { attributes: 0x41, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] };
  const text = '전결 07/09';
  const faces = ['hangul', 'latin', 'symbol', 'other'].map((language) => ({
    language,
    id: 0,
    name,
  }));
  const widths = (format, meta, cell = true, height = 900) => {
    const content = {
      format,
      characterShapes: [{ id: 0, height, bold: false, italic: false }],
      characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
      characterFontMetrics: [
        { id: 0, values: { ratio: Array(7).fill(100), spacing: Array(7).fill(0) } },
      ],
      fontFaces: faces,
      fontFaceMetadata: faces.map((face) => ({ ...face, format, substitute: null, ...meta })),
    };
    const style = createTextStyle(content, '12px serif');
    const p = {
      text,
      tableCell: cell,
      characterRanges: [{ start: 0, end: text.length, charShapeId: 0 }],
    };
    return [...text].map((ch, unit) => {
      const width = style.measuredWidth(p, unit, 'text', ch);
      if (cell) {
        const spacing = style.cellSpacing(p, unit, ch, width);
        assert.equal(spacing?.preventWidening === true, !meta.substitute, ch);
      }
      return Math.round(width * 75);
    });
  };
  for (const [format, meta] of [
    ['hwpx', xml],
    ['hwp5', bin],
  ]) {
    const printed = widths(format, meta);
    assert.deepEqual(printed, [872, 872, 448, 496, 496, 336, 496, 496]);
    assert.equal(
      printed.reduce((a, b) => a + b),
      4512,
    );
    assert.notDeepEqual(widths(format, meta, false), printed);
    assert.notDeepEqual(widths(format, { ...meta, substitute: {} }), printed);
  }
});

test('장평과 자간을 줄인 맑은 고딕 셀의 한글과 영문을 같은 인쇄 글꼴로 잰다', () => {
  const name = '맑은 고딕';
  const faces = ['hangul', 'latin'].map((language) => ({ language, id: 0, name }));
  const xml = {
    format: 'hwpx',
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '3' },
  };
  const bin = { attributes: 0x41, typeInfo: [2, 0, 5, 3, 2, 0, 0, 2, 0, 4] };
  const options = { text: '차', ratio: 96, spacing: -9 };
  const named = {
    attributes: 0x61,
    typeInfo: [2, 11, 5, 3, 2, 0, 0, 2, 0, 4],
    defaultName: 'Malgun Gothic',
  };
  for (const metadata of [xml, bin, named]) {
    const [hangul, latin] = faces;
    const measure = (face, opt, meta = metadata) => cellMeasure(face, meta, { ...options, ...opt });
    const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} vs ${b}`);
    const { cell, body } = measure(hangul, {});
    near(cell.width * 75, 1116);
    near(cell.advance * 75, 1016);
    near((19 * cell.advance + cell.width) * 75, 20420);
    assert.equal(cell.fitGlyph, true);
    const last = measure(hangul, { text: '황', height: 1000, ratio: 94, spacing: -8 }).cell;
    near(last.width * 75, 908);
    assert.equal(last.fitGlyph, true);
    near(last.advance * 75, 836);
    near((19 * last.advance + last.width) * 75, 16792);
    near(measure(latin, { text: 'S' }).cell.width * 75, 708);
    near(body.width * 75, 1152);
    near(measure(hangul, { spacing: 0 }).cell.width * 75, 1152);
    near(measure(hangul, { ratio: 100 }).cell.width * 75, 1200);
    near(measure(hangul, {}, { ...metadata, substitute: {} }).cell.width * 75, 1152);
  }
  for (const metadata of [
    { ...named, defaultName: 'Other' },
    { ...named, typeInfo: bin.typeInfo },
  ]) {
    assert.equal(cellMeasure(faces[0], metadata, options).cell.width * 75, 1152);
  }
});

test('맑은 고딕 표 셀에서 음수 자간의 별표에도 글꼴 폭을 먼저 적용한다', () => {
  const face = { language: 'latin', id: 0, name: '맑은 고딕' };
  const xml = {
    format: 'hwpx',
    font: { face: face.name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '3' },
  };
  const bin = { attributes: 0x41, typeInfo: [2, 0, 5, 3, 2, 0, 0, 2, 0, 4] };
  const options = { text: '*', height: 1200, ratio: 100, spacing: -18 };
  for (const metadata of [xml, bin]) {
    const { cell, body } = cellMeasure(face, metadata, options);
    assert.equal(cell.width, 596 / 75);
    assert.equal(cell.fitGlyph, true);
    const plain = cellMeasure(face, metadata, { ...options, height: 1100, spacing: 0 }).cell;
    assert.equal(plain.fitGlyph, true);
    assert.equal(plain.width, 548 / 75);
    assert.ok(18 * plain.width * 75 <= 9960 && 19 * plain.width * 75 > 9960);
    assert.ok(Math.abs(cell.advance * 75 - 596 * 0.82) < 1e-6);
    assert.ok(14 * cell.advance * 75 <= 7284 && 15 * cell.advance * 75 > 7284);
    assert.notEqual(body.width, cell.width);
    assert.notEqual(
      cellMeasure(face, { ...metadata, substitute: {} }, options).cell.width,
      cell.width,
    );
  }
});

test('맑은 고딕 셀의 감소액은 일반 숫자와 폭 캐시를 공유하지 않는다', () => {
  const name = '맑은 고딕';
  const faces = ['hangul', 'latin', 'symbol', 'other'].map((language) => ({
    language,
    id: 0,
    name,
  }));
  const xml = {
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '3' },
  };
  const bin = { attributes: 0x41, typeInfo: [2, 0, 5, 3, 2, 0, 0, 2, 0, 4] };
  const context = {
    measureText: () => ({ width: 7, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 2 }),
  };
  const make = (format, meta, bold = false) => {
    const content = {
      format,
      characterShapes: [{ id: 0, height: 1200, bold, italic: false }],
      characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
      fontFaces: faces,
      fontFaceMetadata: faces.map((face) => ({ ...face, format, substitute: null, ...meta })),
    };
    const measure = createPreviewTextMeasure(context, createTextStyle(content, '16px serif'), {
      projectionMemo: true,
    });
    return (text, tableCell = true, controls = {}) => {
      const p = {
        ...controls,
        text,
        tableCell,
        characterRanges: [{ start: 0, end: text.length, charShapeId: 0 }],
      };
      return [...text].map((ch, unit) => measure(ch, p, unit, 'text').width / 16);
    };
  };
  const label = '(△12,428.3)';
  const expected = [0.313, 0.97, 0.55, 0.55, 0.258, 0.55, 0.55, 0.55, 0.27, 0.55, 0.313];
  for (const [format, meta] of [
    ['hwpx', xml],
    ['hwp5', bin],
  ]) {
    const read = make(format, meta);
    const plain = read('(12,428.3)');
    assert.deepEqual(read(label), expected);
    if (format === 'hwp5') {
      const mark = { kind: 'column', unit: 0, paragraph: 44, control_node: 239 };
      const anchored = (anchor) =>
        read('\ufffc' + label, true, { paragraph: 44, structuralAnchors: [anchor] }).slice(1);
      assert.notDeepEqual(anchored({ ...mark, kind: 'picture' }), expected);
      assert.deepEqual(anchored(mark), expected);
      assert.notDeepEqual(anchored({ ...mark, paragraph: 45 }), expected);
      assert.notDeepEqual(read('\ufffc' + label).slice(1), expected);
    }
    assert.deepEqual(read('(12,428.3)'), plain);
    assert.notEqual(plain[1], expected[2]);
    assert.notEqual(read('(△12,42.3)')[2], expected[2]);
    assert.notEqual(read(label, false)[0], expected[0]);
    assert.notDeepEqual(make(format, meta, true)(label), expected);
    assert.notDeepEqual(make(format, { ...meta, substitute: {} })(label), expected);
  }
});

test('맑은 고딕 표 셀에서 목록의 첫 점과 한글은 같은 폭을 쓰고 표 높이 보정으로 좁히지 않는다', () => {
  const name = '맑은 고딕';
  const faces = ['hangul', 'symbol'].map((language) => ({ language, id: 0, name }));
  const hwpx = {
    format: 'hwpx',
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', proportion: '3' },
    substitute: null,
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 5, 3, 2, 0, 0, 2, 0, 4], substitute: null };
  const context = {
    measureText: () => ({ width: 7, actualBoundingBoxAscent: 12, actualBoundingBoxDescent: 2 }),
  };
  for (const [format, data] of Object.entries({ hwpx, hwp5 })) {
    const create = ({ symbol = data, hangul = data, bold = false } = {}) => {
      const content = {
        format,
        characterShapes: [{ id: 0, height: 1200, bold, italic: false }],
        characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
        fontFaces: faces,
        fontFaceMetadata: faces.map((face) => ({
          ...face,
          ...(face.language === 'symbol' ? symbol : hangul),
        })),
      };
      return createPreviewTextMeasure(context, createTextStyle(content, '16px serif'), {
        projectionMemo: true,
      });
    };
    const cached = create();
    const measure = (text, unit, options) => {
      const m = options ? create(options) : cached,
        cell = options?.cell ?? true;
      const p = {
        text,
        characterRanges: [{ start: 0, end: text.length, charShapeId: 0 }],
        tableCell: cell,
      };
      return m(text[unit], p, unit, 'text');
    };
    const list = '∙ 표 안의 글';
    assert.equal(measure('표 기호 ∙', 0).width, 16);
    assert.equal(measure('표 기호 ∙', 5).width, 5.6);
    const point = measure(list, 0);
    assert.equal(point.width, 15.52);
    assert.equal(point.fitGlyph, true);
    assert.equal(measure(list, 2).width, 15.52);
    for (const opts of [
      { cell: false },
      { bold: true },
      { symbol: { ...data, typeInfo: null } },
      { hangul: { ...data, substitute: {} } },
    ]) {
      assert.equal(measure(list, 0, opts).width, 5.6);
      assert.equal(measure(list, 2, opts).width, 16);
    }
    assert.equal(measure('중간 ∙ 기호', 3).width, 5.6);
    assert.equal(measure('∙AutoCAD', 0).width, 15.52);
    assert.equal(measure('∙항목∙표', 3).width, 5.6);
    assert.equal(measure('표', 0).width, 16);
    assert.equal(measure('· 다른 점', 2).width, 16);
  }
});

test('외부 바탕체를 쓴 표 셀의 한글, 반각 가운뎃점, 쉼표는 인쇄한 폭을 쓴다', () => {
  const name = '바탕체';
  const font = { type: 'TTF', face: name, isEmbedded: '0' };
  const hwpx = {
    format: 'hwpx',
    font,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '9' },
  };
  const hwp5 = { attributes: 65, typeInfo: [2, 0, 6, 9, 0, 1, 1, 1, 1, 1] };
  const fontFaces = ['hangul', 'latin', 'symbol', 'other', 'japanese'].map((language) => ({
    language,
    id: 0,
    name,
  }));
  const width = (format, metadata, text, { cell = true, bold = false } = {}) => {
    const measure = createMeasuredFontWidth({
      format,
      fontFaces,
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaceMetadata: fontFaces.map((f) => ({ ...f, substitute: null, ...metadata })),
    });
    return measure(
      { id: 1, height: 1200, bold, italic: false },
      { tableCell: cell, text },
      0,
      'text',
      text,
      '16px serif',
    );
  };
  for (const [format, meta] of Object.entries({ hwpx, hwp5 })) {
    for (const [ch, em] of [
      ['한', 0.97],
      ['･', 0.485],
      ['1', 0.55],
      [',', 0.258],
      ['.', 0.27],
      [' ', 0.5],
    ])
      assert.equal(width(format, meta, ch), 16 * em, ch);
    assert.equal(width(format, meta, '한', { cell: false }), 16);
    assert.equal(width(format, meta, '한', { bold: true }), 16);
    assert.equal(width(format, { ...meta, substitute: {} }, '한'), 16);
    assert.equal(width(format, { ...meta, typeInfo: null }, '한'), 16);
  }
  for (const attrs of [{ face: '바탕' }, { isEmbedded: '1' }, { binaryItemIDRef: 'font-1' }])
    assert.equal(width('hwpx', { ...hwpx, font: { ...font, ...attrs } }, '한'), 16);
  assert.equal(width('hwp5', { ...hwp5, attributes: 97, defaultName: 'BatangChe' }, '한'), 16);
});

for (const name of ['바탕', 'Haansoft Batang'])
  test(`문서에 내장되지 않은 ${name} 일반체와 굵은 본문의 한글 폭을 구분한다`, () => {
    const metadata = {
      hwpx: {
        format: 'hwpx',
        font: { face: name, type: 'TTF', isEmbedded: '0' },
        typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
      },
      hwp5: { attributes: 65, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] },
    };
    for (const [format, meta] of Object.entries(metadata)) {
      const width = (text, { bold = false, italic = false, tableCell = false, ...rest } = {}) => {
        const fontFaces = ['hangul', 'latin'].map((language) => ({ language, id: 0, name }));
        const measure = createMeasuredFontWidth({
          format,
          fontFaces,
          characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
          fontFaceMetadata: fontFaces.map((f) => ({ ...f, substitute: null, ...meta, ...rest })),
        });
        return measure(
          { id: 1, height: 1200, bold, italic },
          { text, tableCell },
          0,
          'text',
          text,
          '16px serif',
        );
      };
      for (const bold of [true, false]) {
        assert.equal(width('다', { bold }), 16 * 0.97);
        assert.equal(width('.', { bold }), 16 * 0.32);
        for (const mark of '(),') assert.equal(width(mark, { bold }), 16 * 0.32);
        assert.equal(width('3', { bold }), 16 * 0.55);
      }
      if (name === '바탕') {
        // The two straight quotes in "로로구역"이라 share 7.68 pt at 12 pt.
        const phrase = [...'"로로구역"이라'].reduce((sum, ch) => sum + width(ch), 0);
        assert.ok(Math.abs(phrase * 0.75 - 77.52) < 1e-8);
        for (const [word, points] of [
          ['탱크정부(tank', 76.1],
          ['top)와', 33.96],
          ['수평면(level)', 69.12],
        ]) {
          const pt = [...word].reduce((sum, ch) => sum + width(ch), 0) * 0.75;
          assert.ok(Math.abs(pt - points) < 0.013, word);
        }
        for (const variant of [
          { bold: true },
          { italic: true },
          { tableCell: true },
          { substitute: {} },
        ])
          assert.notEqual(width('"', variant), 16 * 0.32);
        assert.deepEqual(
          [...'RMS'].map((c) => width(c)),
          [0.66, 0.839, 0.627].map((em) => 16 * em),
        );
        assert.notEqual(width('R', { bold: true }), 16 * 0.66);
        assert.notEqual(width('M', { tableCell: true }), 16 * 0.839);
        const cell = { tableCell: true };
        const label = [...'높이의'].reduce((sum, ch) => sum + width(ch, cell), 0);
        assert.ok(Math.abs(label * 0.75 - 34.92) < 1e-8);
        assert.equal(width('1', cell), 16 * 0.55);
        assert.equal(width('.', cell), 16 * 0.32);
      }
      for (const opts of [
        { tableCell: true, bold: true },
        { tableCell: true, italic: true },
        { tableCell: true, substitute: {} },
        ...(name === '바탕' ? [] : [{ tableCell: true }]),
        { italic: true },
        { substitute: {} },
        { typeInfo: null },
      ])
        assert.equal(width('다', opts), 16);
      if (format === 'hwpx')
        assert.equal(width('다', { font: { ...meta.font, isEmbedded: '1' } }), 16);
      if (format === 'hwp5' && name === 'Haansoft Batang') {
        const named = {
          attributes: 0x61,
          defaultName: name,
          typeInfo: [2, 3, 6, 0, 0, 1, 1, 1, 1, 1],
        };
        assert.equal(width('확', named), 16 * 0.97);
        assert.equal(width('(', named), 16 * 0.32);
        assert.equal(width('확', { ...named, defaultName: 'Batang' }), 16);
        assert.equal(width('확', { ...named, substitute: {} }), 16);
      }
    }
  });

test('unclassified Hanyang TTF fallback widths distinguish body Gothic from table text', () => {
  const measure = (format, name, extra = {}) => {
    const face = { face: name, type: 'TTF', isEmbedded: '0' };
    const meta = format === 'hwpx' ? { format, font: face } : { attributes: 1 };
    const fonts = ['hangul', 'latin', 'symbol', 'other'].map((language) => ({ language, id: 1 }));
    const width = createMeasuredFontWidth({
      format,
      fontFaces: fonts.map((id) => ({ ...id, name })),
      fontFaceMetadata: fonts.map((id) => ({
        ...id,
        ...meta,
        substitute: null,
        typeInfo: null,
        ...extra,
      })),
      characterFontReferences: [{ id: 2, fontIds: Array(7).fill(1) }],
    });
    return (text, tableCell = true, bold = false, options = {}) =>
      width(
        { id: 2, height: 1200, bold, italic: false },
        { text, tableCell, ...options },
        0,
        'text',
        text,
        '16px serif',
      );
  };
  for (const format of ['hwp5', 'hwpx'])
    for (const name of ['한양신명조', '한양중고딕']) {
      const width = measure(format, name);
      assert.equal(width('문'), 16 * 0.97);
      assert.equal(width('3'), 16 * 0.55);
      assert.equal(width('.'), 16 * 0.27);
      if (name === '한양중고딕') {
        assert.equal(width('문', false), 16 * 0.97);
        assert.equal(width('·', false), 16 * 0.294);
        assert.equal(width(':', false), 16 * 0.312);
        assert.equal(width('*', false), 16 * 0.498);
        assert.equal(width('문', false, false, { drawingText: true }), 16);
        assert.notEqual(width('문', false, true), 16 * 0.97);
      } else assert.equal(width('문', false), 16);
      assert.notEqual(width('문', true, true), 16 * 0.97);
      for (const extra of [
        { substitute: { face: '바탕' } },
        { typeInfo: {} },
        { defaultName: 'Other' },
        ...(format === 'hwpx'
          ? [
              { font: { face: name, type: 'TTF', isEmbedded: '1' } },
              { font: { face: name, type: 'TTF', isEmbedded: '0', binaryItemIDRef: 'bin1' } },
            ]
          : [{ attributes: 2 }]),
      ]) {
        const excluded = measure(format, name, extra);
        assert.notEqual(excluded('문'), 16 * 0.97);
        assert.notEqual(excluded('문', false), 16 * 0.97);
      }
    }
});

test('대체 글꼴이 HCR Batang인 굴림체 보통 본문의 줄 너비는 한글·영문과 빈칸을 따로 계산한다', () => {
  const font = { face: '굴림체', type: 'TTF', isEmbedded: '0' };
  const fontFaces = ['hangul', 'latin', 'symbol', 'other'].map((language) => ({
    language,
    id: 0,
    name: font.face,
  }));
  for (const metadata of [
    { format: 'hwpx', font, substitute: { ...font, face: 'HCR Batang' }, typeInfo: null },
    {
      format: 'hwp5',
      attributes: 0x81,
      substitute: { kind: 1, name: 'HCR Batang' },
      typeInfo: null,
    },
  ]) {
    const width = (
      text,
      height,
      { ratio = 100, spacing = 0, bold = false, italic = false } = {},
    ) => {
      const values = { ratio: Array(7).fill(ratio), spacing: Array(7).fill(spacing) };
      const measure = createMeasuredFontWidth({
        format: metadata.format,
        fontFaces,
        characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
        characterFontMetrics: [{ id: 1, values }],
        fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...metadata })),
      });
      return measure(
        { id: 1, height, bold, italic },
        { text },
        0,
        'text',
        text,
        `${height / 75}px serif`,
      );
    };
    for (const [height, units] of [
      [800, 776],
      [900, 872],
      [950, 920],
      [1000, 972],
      [1050, 1016],
      [1100, 1068],
      [1200, 1164],
      [1250, 1212],
      [1300, 1260],
      [1400, 1360],
    ])
      assert.equal(width('한', height), units / 75);
    for (const [text, units] of [
      ['A', 588],
      ['i', 244],
      ['a', 508],
      ['0', 496],
      ['.', 244],
      [' ', 448],
    ])
      assert.equal(width(text, 900), units / 75);
    for (const override of [{ ratio: 95 }, { spacing: -3 }, { bold: true }, { italic: true }])
      assert.equal(width('한', 900, override), 12 * 0.97);
  }
});

test('외부 굴림체의 HCR Batang 대체와 KoPubWorld바탕체 Light는 확인한 인쇄 폭을 쓴다', () => {
  const name = 'KoPubWorld바탕체 Light';
  const font = { face: name, type: 'TTF', isEmbedded: '0' };
  const substitute = { ...font, face: 'HCR Batang' };
  const info = { familyType: 'FCAT_UNKNOWN', weight: '3', proportion: '0' };
  const typeInfo = [0, 0, 3, 0, 0, 0, 0, 0, 0, 0];
  const xml = { format: 'hwpx', font, substitute, typeInfo: null };
  const binary = { attributes: 0x81, substitute: { kind: 1, name: 'HCR Batang' }, typeInfo: null };
  const measure = (metadata, text = '한', family = name, options = {}) => {
    const { height = 1200, ratio = 100, spacing = 0, paragraph, ...style } = options;
    const fontFaces = ['hangul', 'latin', 'symbol', 'other'].map((language) => ({
      language,
      id: 0,
      name: family,
    }));
    const resolve = createMeasuredFontWidth({
      format: metadata.format ?? 'hwp5',
      fontFaces,
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      characterFontMetrics:
        options.ratio === undefined
          ? undefined
          : [{ id: 1, values: { ratio: Array(7).fill(ratio), spacing: Array(7).fill(spacing) } }],
      fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...metadata })),
    });
    return resolve(
      { id: 1, height, ...style },
      { text, ...paragraph },
      0,
      'text',
      text,
      `${height / 75}px serif`,
    );
  };
  const gulim = { ...xml, font: { ...font, face: '굴림체' } };
  for (const face of [gulim, binary]) {
    for (const [ch, em] of [
      ['한', 0.97],
      ['A', 0.654],
      ['"', 0.339],
      ["'", 0.26],
      ['=', 0.534],
    ])
      assert.equal(measure(face, ch, '굴림체'), em * 16);
    assert.equal(measure({ ...face, substitute: null }, '"', '굴림체'), 8);
  }
  assert.equal(measure({ ...gulim, font: { ...gulim.font, isEmbedded: '1' } }, '"', '굴림체'), 8);
  assert.equal(measure({ ...binary, attributes: 0xc1, typeInfo }, '"', '굴림체'), 8);
  for (const metadata of [
    xml,
    binary,
    { ...xml, substitute: null, typeInfo: info },
    { attributes: 0x41, substitute: null, typeInfo },
  ]) {
    for (const [text, em] of [
      ['한', 0.97],
      ['A', 0.654],
      ['n', 0.595],
      ['.', 0.27],
      [' ', 0.5],
      ['1', 0.55],
    ])
      assert.equal(measure(metadata, text), 16 * em, text);
    assert.equal(measure({ ...metadata, defaultName: 'Other' }), 14.88);
    assert.equal(measure(metadata, '한', 'KoPubWorld바탕체_Pro Light'), 14.88);
    const compressed = (ch, options) =>
      measure(metadata, ch, name, { height: 1000, ratio: 95, ...options }) * 75 * 0.95;
    for (const [ch, units] of [
      ['한', 920],
      ['①', 920],
      ['㉡', 920],
      [',', 244],
      [' ', 476],
    ])
      assert.ok(Math.abs(compressed(ch, { useFontSpace: false }) - units) < 1e-6, ch);
    assert.ok(Math.abs(compressed(' ', { useFontSpace: true }) - 284) < 1e-6);
    for (const other of [
      { ratio: 100 },
      { spacing: 1 },
      { height: 1200 },
      { bold: true },
      { italic: true },
      { paragraph: { tableCell: {} } },
      { paragraph: { drawingText: true } },
    ])
      assert.equal(compressed(' ', { ...other, useFontSpace: true }), compressed(' ', other));
  }
  for (const metadata of [
    { ...xml, font: { ...font, isEmbedded: '1' } },
    { ...xml, substitute: { ...substitute, binaryItemIDRef: 'img' } },
    { ...xml, substitute: { ...substitute, face: '한컴바탕' } },
    { ...xml, substitute: null, typeInfo: { ...info, weight: '5' } },
    { ...xml, substitute: null, typeInfo: null },
    { ...binary, attributes: 0xc1, typeInfo },
    { ...binary, substitute: { kind: 0, name: 'HCR Batang' } },
    { attributes: 0x41, substitute: null, typeInfo: typeInfo.slice(0, 9) },
    { attributes: 0x41, substitute: null, typeInfo: [2, ...typeInfo.slice(1)] },
  ])
    assert.equal(measure(metadata), 14.88);
});

test('분류가 고딕인 외부 고딕 HFT의 ASCII는 가변폭이고 한글은 전각이다', () => {
  const name = '고딕';
  const font = { face: name, type: 'HFT', isEmbedded: '0' };
  const xml = {
    format: 'hwpx',
    font,
    substitute: null,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '0', proportion: '0' },
  };
  const bin = { attributes: 0x42, substitute: null, typeInfo: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  const width = (
    metadata,
    text,
    other = name,
    printMetrics = false,
    style = {},
    paragraph = {},
  ) => {
    const fontFaces = ['hangul', 'latin'].map((language, i) => ({
      language,
      id: 0,
      name: i ? other : name,
    }));
    const resolve = createMeasuredFontWidth({
      format: metadata.format ?? 'hwp5',
      fontFaces,
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      characterFontMetrics: printMetrics
        ? [{ id: 1, values: { ratio: Array(7).fill(100), spacing: Array(7).fill(0) } }]
        : undefined,
      fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...metadata })),
    });
    return resolve(
      { id: 1, height: 1000, ...style },
      { text, ...paragraph },
      0,
      'text',
      text,
      printMetrics ? '13.333333333333334px serif' : '10px serif',
    );
  };
  for (const meta of [xml, bin]) {
    for (const [text, em] of [
      ['A', 0.654],
      ['n', 0.595],
      ['1', 0.55],
      [' ', 0.5],
      ['한', 1],
    ])
      assert.equal(width(meta, text), 10 * em, text);
    assert.equal(width(meta, 'n', '명조'), 5);
    for (const [ch, units] of [
      ['=', 536],
      ['|', 344],
      ['&', 760],
      [' ', 500],
    ])
      assert.ok(Math.abs(width(meta, ch, name, true) * 75 - units) < 1e-6, ch);
    assert.equal(width(meta, ' ', name, true, { useFontSpace: true }), 4);
    for (const style of [{ bold: true }, { italic: true }, { height: 900 }])
      assert.equal(
        width(meta, ' ', name, true, { ...style, useFontSpace: true }),
        width(meta, ' ', name, true, style),
      );
    for (const paragraph of [{ tableCell: {} }, { drawingText: true }])
      assert.equal(
        width(meta, ' ', name, true, { useFontSpace: true }, paragraph),
        width(meta, ' ', name, true, {}, paragraph),
      );
    assert.equal(width({ ...meta, defaultName: 'Gothic' }, 'n'), 5);
    assert.equal(width({ ...meta, substitute: { kind: 1, name: 'Other' } }, 'n'), 5);
  }
  for (const m of [
    { ...xml, font: { ...font, isEmbedded: '1' } },
    { ...xml, font: { ...font, binaryItemIDRef: 'ref' } },
    { ...xml, typeInfo: { ...xml.typeInfo, familyType: 'FCAT_UNKNOWN' } },
    { ...bin, attributes: 0x41 },
    { ...bin, typeInfo: [2, 0, 1, 0, 0, 0, 0, 0, 0, 0] },
    { ...bin, typeInfo: null },
  ])
    assert.equal(width(m, 'n'), 5);
});

test('한컴 고딕 외부 TTF에서 장평을 적용한 뒤 4 단위로 내리며 장평은 한 번만 반영한다', () => {
  const name = '한컴 고딕';
  const font = { face: name, type: 'TTF', isEmbedded: '0' };
  const hwpx = {
    format: 'hwpx',
    font,
    substitute: null,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '0' },
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 5, 0, 0, 0, 0, 0, 0, 0], substitute: null };
  const measure = (meta, ratio = 95) => {
    const fontFaces = ['hangul', 'latin', 'other'].map((language) => ({ language, id: 0, name }));
    const width = createMeasuredFontWidth({
      format: meta.format ?? 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      characterFontMetrics: [{ id: 1, values: { ratio: Array(7).fill(ratio) } }],
      fontFaces,
      fontFaceMetadata: fontFaces.map((f) => ({ ...f, ...meta })),
    });
    return (text) =>
      width({ id: 1, height: 1500, bold: true }, { text }, 0, 'text', text, '20px sans-serif');
  };
  for (const meta of [hwpx, hwp5]) {
    const unscaled = measure(meta, 100);
    assert.equal(unscaled('가'), 20 * 0.97);
    assert.equal(unscaled('2'), 20 * 0.55);
    const scaled = measure(meta);
    const units = (text) => scaled(text) * 0.95 * 75;
    for (const [text, expected] of [
      ['가', 1380],
      ['2', 780],
      [' ', 712],
    ])
      assert.ok(Math.abs(units(text) - expected) < 1e-7, text);
    // The 46,476-unit cell fits 29 syllables, one digit and eight spaces.
    const used = units('한') * 29 + units('2') + units(' ') * (7 + 0.96);
    assert.ok(used <= 46476 && used + units('한') > 46476);
    assert.equal(measure({ ...meta, defaultName: 'Other' })('한'), 20 * 0.84);
  }
  for (const meta of [
    { ...hwpx, font: { ...font, isEmbedded: '1' } },
    { ...hwpx, font: { ...font, binaryItemIDRef: 'ref' } },
    { ...hwpx, typeInfo: { ...hwpx.typeInfo, weight: '6' } },
    { ...hwp5, typeInfo: [2, 0, 6, 0, 0, 0, 0, 0, 0, 0] },
    { ...hwp5, substitute: { kind: 1, name: 'Other' } },
  ])
    assert.equal(measure(meta)('한'), 20 * 0.84);
});

test('외부 맑은 고딕의 본문 숫자와 숫자 사이 쉼표는 표 안의 폭 및 일반 문장 부호와 구분한다', () => {
  const name = '맑은 고딕';
  const font = { face: name, type: 'TTF', isEmbedded: '0' };
  const hwpx = {
    format: 'hwpx',
    font,
    substitute: null,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '3' },
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 5, 3, 2, 0, 0, 2, 0, 4], substitute: null };
  const measure = (meta, extra = {}) => {
    const fontFaces = ['hangul', 'latin', 'other', 'symbol'].map((language) => ({
      language,
      id: 0,
      name,
    }));
    const width = createMeasuredFontWidth({
      format: meta.format ?? 'hwp5',
      fontFaces,
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...meta })),
    });
    return (text, unit) =>
      width({ id: 1, height: 1200 }, { text, ...extra }, unit, 'text', text[unit], '16px serif');
  };
  for (const meta of [hwpx, hwp5]) {
    const value = measure(meta);
    assert.equal(value('3,591', 0), 16 * 0.55);
    assert.equal(value('3,591', 1), 16 * 0.258);
    assert.equal(value('기준, 2', 2), 16 * 0.18);
    assert.equal(value('1,', 1), 16 * 0.18);
    assert.equal(value(',1', 0), 16 * 0.18);
    for (const extra of [{ tableCell: {} }, { drawingText: {} }]) {
      assert.equal(measure(meta, extra)('3,591', 1), 16 * 0.18);
      assert.equal(measure(meta, extra)('3,591', 0), 16 * 0.54);
    }
    assert.equal(measure({ ...meta, defaultName: 'Other' })('5', 0), 16 * 0.54);
    assert.equal(measure({ ...meta, substitute: { kind: 1, name: 'Other' } })('5', 0), 16 * 0.54);
  }
  assert.equal(measure({ ...hwpx, font: { ...font, isEmbedded: '1' } })('5', 0), 16 * 0.54);
});

test('함초롬돋움 외부 TTF의 굵기 5, 비례 4인 본문은 인쇄된 한글과 영문 폭을 따른다', () => {
  const name = '함초롬돋움';
  const xml = {
    format: 'hwpx',
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    substitute: null,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '4' },
  };
  const binary = { attributes: 0x41, typeInfo: [2, 0, 5, 4, 0, 1, 1, 1, 1, 1], substitute: null };
  const named = {
    ...binary,
    attributes: 0x61,
    defaultName: 'HCR Dotum',
    typeInfo: [2, 3, 5, 4, 0, 1, 1, 1, 1, 1],
  };
  const measure = (meta, text = '집', fields = {}) => {
    const fontFaces = ['hangul', 'latin'].map((language) => ({ language, id: 0, name }));
    const width = createMeasuredFontWidth({
      format: meta.format ?? 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaces,
      fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...meta })),
    });
    return width({ id: 1, height: 1200 }, { text, ...fields }, 0, 'text', text, '16px sans-serif');
  };
  for (const meta of [xml, binary, named]) {
    assert.equal(measure(meta), 16 * 0.97);
    assert.equal(measure(meta, 'C'), 16 * 0.633);
    assert.equal(measure(meta, '집', { tableCell: true }), 16 * 0.93);
    assert.equal(measure(meta, '집', { drawingText: true }), 16 * 0.93);
    assert.equal(measure({ ...meta, substitute: { kind: 1, name: 'Other' } }), 16 * 0.93);
  }
  assert.equal(measure({ ...xml, font: { ...xml.font, isEmbedded: '1' } }), 16 * 0.93);
  assert.equal(measure({ ...binary, typeInfo: [2, 0, 5, 3, 0, 1, 1, 1, 1, 1] }), 16 * 0.93);
  assert.equal(measure({ ...named, defaultName: 'HCR Batang' }), 16 * 0.93);
  assert.equal(measure({ ...named, typeInfo: binary.typeInfo }), 16 * 0.93);
});

test('한컴산뜻돋움 외부 TTF의 굵기와 비례가 모두 0인 셀에서만 함초롬돋움 인쇄 폭을 적용한다', () => {
  const name = '한컴산뜻돋움';
  const hwpx = {
    format: 'hwpx',
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    substitute: null,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '0', proportion: '0' },
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0], substitute: null };
  const measure = (meta, tableCell) => {
    const face = { language: 'hangul', id: 0, name };
    const width = createMeasuredFontWidth({
      format: meta.format ?? 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      characterFontMetrics: [{ id: 1, values: { ratio: Array(7).fill(98) } }],
      fontFaces: [face],
      fontFaceMetadata: [{ ...face, ...meta }],
    });
    return width(
      { id: 1, height: 1200 },
      { text: '통', tableCell },
      0,
      'text',
      '통',
      '16px sans-serif',
    );
  };
  const cell = { tableNode: 1, listNode: 2 };
  for (const meta of [hwpx, hwp5]) {
    assert.ok(Math.abs(measure(meta, cell) * 0.98 * 75 - 1140) < 1e-7);
    assert.equal(measure(meta), 16 * 0.92);
    assert.equal(measure({ ...meta, substitute: { kind: 1, name: 'Other' } }, cell), 16 * 0.92);
  }
  for (const meta of [
    { ...hwpx, font: { ...hwpx.font, isEmbedded: '1' } },
    { ...hwpx, typeInfo: { ...hwpx.typeInfo, weight: '6', proportion: '4' } },
    { ...hwp5, typeInfo: [2, 0, 6, 4, 0, 0, 0, 0, 0, 0] },
  ])
    assert.equal(measure(meta, cell), 16 * 0.92);
});

test('명조 HFT 보통 본문 9pt에서 한컴이 인쇄한 한글과 영문의 폭을 함께 적용한다', () => {
  const name = '명조';
  const hwpx = {
    format: 'hwpx',
    font: { face: name, type: 'HFT', isEmbedded: '0' },
    substitute: null,
    typeInfo: {
      familyType: 'FCAT_MYUNGJO',
      weight: '0',
      proportion: '0',
      contrast: '0',
      strokeVariation: '0',
      armStyle: '0',
      letterform: '0',
      midline: '0',
      xHeight: '0',
    },
  };
  const hwp5 = { attributes: 0x42, typeInfo: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0], substitute: null };
  const fontFaces = ['hangul', 'latin'].map((language) => ({ language, id: 0, name }));
  function width(meta, options = {}) {
    const measure = createMeasuredFontWidth({
      format: meta.format ?? 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaces,
      fontFaceMetadata: fontFaces.map((face) => ({ ...face, ...meta })),
    });
    const shape = { id: 1, height: 900, bold: false, italic: false, ...options };
    return (text, tableCell = null) =>
      measure(shape, { text, tableCell }, 0, 'text', text, '12px serif');
  }
  for (const meta of [hwpx, hwp5]) {
    const w = width(meta);
    for (const [ch, em] of [
      ['가', 0.97],
      ['S', 0.627],
      ['i', 0.287],
      ['9', 0.55],
      ['.', 0.32],
      ['%', 0.83],
    ])
      assert.equal(w(ch), 12 * em, ch);
    assert.notEqual(w('가', { listNode: 1 }), 12 * 0.97);
    assert.notEqual(width(meta, { italic: true })('가'), 12 * 0.97);
    assert.notEqual(width({ ...meta, substitute: { name: '기타' } })('가'), 12 * 0.97);
  }
  assert.notEqual(width({ ...hwpx, font: { ...hwpx.font, isEmbedded: '1' } })('가'), 12 * 0.97);
  assert.notEqual(width({ ...hwp5, attributes: 0x41 })('가'), 12 * 0.97);
});

test('휴먼명조 외부 TTF 본문은 한글의 이동 거리와 양쪽 언어의 문장부호 폭을 구별한다', () => {
  for (const format of ['hwpx', 'hwp5']) {
    const name = '휴먼명조';
    function style({ spacing = -1, bold = false, substitute = null, ratio = 100 } = {}) {
      const fontFaces = ['hangul', 'latin', 'other'].map((language) => ({ name, id: 0, language }));
      const fontFaceMetadata = fontFaces.map((face) => {
        const weight = face.language === 'other' ? 6 : 5;
        const metadata =
          format === 'hwpx'
            ? {
                format,
                font: { face: name, type: 'TTF', isEmbedded: '0' },
                typeInfo: { familyType: 'FCAT_GOTHIC', proportion: '4', weight: String(weight) },
              }
            : { attributes: 0x41, typeInfo: [2, 1, weight, 4, 0, 1, 1, 1, 1, 1] };
        return { ...face, ...metadata, substitute: face.language === 'latin' ? substitute : null };
      });
      return createTextStyle(
        {
          format,
          fontFaces,
          fontFaceMetadata,
          characterShapes: [{ id: 0, height: 1000, bold, italic: false }],
          characterFontReferences: [{ id: 0, fontIds: Array(7).fill(0) }],
          characterFontMetrics: [
            {
              id: 0,
              values: {
                ratio: Array(7).fill(ratio),
                spacing: Array(7).fill(spacing),
                relativeSize: Array(7).fill(100),
                offset: Array(7).fill(0),
              },
            },
          ],
        },
        '16px serif',
      );
    }
    const text = '가,WHO「」';
    const p = { text, characterRanges: [{ start: 0, end: text.length, charShapeId: 0 }] };
    const font = style();
    const width = (at, i, para = p) => at.measuredWidth(para, i, 'text', text[i]);
    const distance = (at, para = p) => at.characterAdvance(para, 0, 'text', 970 / 75);
    const near = (actual, expected) =>
      assert.ok(Math.abs(actual - expected) < 1e-8, String(actual));
    near(distance(font), 964 / 75);
    for (const [i, em] of [0.97, 0.258, 0.897, 0.694, 0.676, 0.5, 0.5].entries())
      near(width(font, i), (1000 / 75) * em);
    for (const rejected of [
      style({ spacing: 0 }),
      style({ bold: true }),
      style({ substitute: {} }),
      style({ ratio: 98 }),
    ])
      assert.notEqual(distance(rejected), 964 / 75);
    for (const para of [
      { ...p, tableCell: { listNode: 1 } },
      { ...p, drawingText: true },
    ])
      assert.notEqual(distance(font, para), 964 / 75);
  }
});

test('본문과 셀의 휴먼명조 HFT와 한컴바탕을 지정한 영문 TTF는 언어별 인쇄 폭과 자간을 따른다', () => {
  const name = '휴먼명조';
  const external = (face, type) => ({ face, type, isEmbedded: '0' });
  const serif = {
    familyType: 'FCAT_MYUNGJO',
    weight: '0',
    proportion: '0',
    contrast: '0',
    strokeVariation: '0',
    armStyle: '0',
    letterform: '0',
    midline: '0',
    xHeight: '0',
  };
  for (const format of ['hwp5', 'hwpx']) {
    const xml = format === 'hwpx';
    const hangul = {
      language: 'hangul',
      id: 0,
      name,
      metadata: xml
        ? { format, font: external(name, 'HFT'), typeInfo: serif, substitute: null }
        : {
            attributes: 0x62,
            defaultName: 'Human Myeongjo',
            typeInfo: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
            substitute: null,
          },
    };
    const latin = {
      language: 'latin',
      id: 0,
      name,
      metadata: xml
        ? {
            format,
            font: external(name, 'TTF'),
            typeInfo: { familyType: 'FCAT_GOTHIC', weight: '5', proportion: '4' },
            substitute: external('한컴바탕', 'TTF'),
          }
        : {
            attributes: 0xc1,
            typeInfo: [2, 1, 5, 4, 0, 1, 1, 1, 1, 1],
            substitute: { name: '한컴바탕', kind: 1 },
          },
    };
    const other = { ...latin, language: 'other' };
    const measure = (ko = hangul.metadata, en = latin.metadata, mark = other.metadata) => {
      const width = createMeasuredFontWidth({
        format,
        fontFaces: [hangul, latin, other],
        fontFaceMetadata: [
          { ...hangul, ...ko },
          { ...latin, ...en },
          { ...other, ...mark },
        ],
        characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      });
      return (text, bold = false, tableCell = { tableNode: 1, listNode: 2 }, drawingText = false) =>
        width(
          { id: 1, height: 1200, bold, italic: false },
          { text, tableCell, drawingText },
          0,
          'text',
          text,
          '16px serif',
        );
    };
    const cell = measure();
    for (const [ch, em] of [
      ['가', 0.97],
      ['/', 0.374],
      ['(', 0.313],
      ['1', 0.55],
      ['-', 0.466],
      ['[', 0.338],
      ['.', 0.27],
    ]) {
      assert.equal(cell(ch), 16 * em, ch);
      assert.equal(cell(ch, true), 16 * em, ch);
      assert.equal(cell(ch, false, null), 16 * em, ch);
      assert.equal(cell(ch, true, null), 16 * em, ch);
    }
    const spacing = hftCellSpacing(
      format,
      (_, ch) => (ch === '가' ? hangul : latin),
      { spacingPercent: () => -10 },
      { id: 1, height: 1000, bold: false, italic: false },
      { text: '가', unit: 0 },
      970 / 75,
    );
    assert.equal(spacing.width, 972 / 75);
    assert.equal(spacing.advance, 876 / 75);
    assert.equal(cell('․'), 16 * 0.288);
    assert.equal(cell('․', false, null), 16 * 0.288);
    assert.notEqual(cell('․', true), 16 * 0.288);
    assert.notEqual(cell('·'), 16 * 0.288);
    assert.notEqual(
      measure(undefined, undefined, { ...other.metadata, substitute: null })('․'),
      16 * 0.288,
    );
    assert.notEqual(measure(undefined, { ...latin.metadata, substitute: null })('․'), 16 * 0.288);
    assert.equal(cell('가', false, null, true), 16);
    assert.equal(
      measure(undefined, { ...latin.metadata, substitute: null })('가', false, null),
      16,
    );
    assert.equal(measure(undefined, { ...latin.metadata, substitute: null })('가'), 16);
    assert.equal(measure({ ...hangul.metadata, substitute: {} })('가'), 16);
    assert.equal(
      measure(undefined, {
        ...latin.metadata,
        substitute: xml
          ? { ...latin.metadata.substitute, binaryItemIDRef: 'embedded' }
          : { name: '한컴바탕', kind: 2 },
      })('가'),
      16,
    );
  }
});

test('한컴바탕 외부 고딕 TTF 셀에서 한글 여섯 자와 공백이 비고 칸에 들어간다', () => {
  const name = '한컴바탕';
  const hwpx = {
    format: 'hwpx',
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    substitute: null,
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 6, 0, 0, 0, 0, 0, 0, 0], substitute: null };
  const cell = { tableNode: 1, listNode: 3 };
  const advance = (meta, tableCell = null) => {
    const face = { language: 'hangul', id: 0, name };
    const width = createMeasuredFontWidth({
      format: meta.format ?? 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      fontFaces: [face],
      fontFaceMetadata: [{ ...face, ...meta }],
    });
    const text = '배수로용 일반';
    return width({ id: 1, height: 900 }, { text, tableCell }, 0, 'text', text[0], '12px serif');
  };
  const named = {
    ...hwp5,
    attributes: 0x61,
    defaultName: 'Haansoft Batang',
    typeInfo: [2, 3, 6, 0, 0, 1, 1, 1, 1, 1],
  };
  assert.equal(advance({ ...named, defaultName: 'Batang' }, cell), 12);
  assert.equal(advance({ ...named, typeInfo: hwp5.typeInfo }, cell), 12);
  for (const meta of [hwpx, hwp5, named]) {
    assert.equal(advance(meta, cell), 12 * 0.97);
    const used = (advance(meta, cell) * 6 + 6) * 75;
    assert.ok(used <= 5705 && used + 900 * 0.97 > 5705);
    assert.equal(advance(meta), 12);
    assert.equal(advance({ ...meta, substitute: { kind: 1, name: '다른 글꼴' } }, cell), 12);
  }
  assert.equal(advance({ ...hwpx, font: { ...hwpx.font, isEmbedded: '1' } }, cell), 12);
  assert.equal(advance({ ...hwp5, typeInfo: [2, 0, 6, 4, 0, 0, 0, 0, 0, 0] }, cell), 12);
});

test('한컴바탕 표 셀의 숫자와 마침표는 한글과 영문 모두 외부 TTF일 때 인쇄 폭을 쓴다', () => {
  const name = '한컴바탕';
  const tableCell = { tableNode: 1, listNode: 2 };
  for (const format of ['hwpx', 'hwp5']) {
    const meta =
      format === 'hwpx'
        ? {
            format,
            font: { face: name, type: 'TTF', isEmbedded: '0' },
            typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
          }
        : { attributes: 0x41, typeInfo: [2, 0, 6, 0, 0, 0, 0, 0, 0, 0] };
    const faces = ['hangul', 'latin'].map((language) => ({ language, id: 0, name }));
    const pair = (cell, change = {}) => {
      const width = createMeasuredFontWidth({
        format,
        fontFaces: faces,
        characterFontReferences: [{ id: 7, fontIds: Array(7).fill(0) }],
        fontFaceMetadata: faces.map((f) => ({
          ...f,
          ...meta,
          substitute: null,
          ...change[f.language],
        })),
      });
      const paragraph = { text: '1.개인정보', tableCell: cell };
      return [0, 1].map((unit) =>
        width(
          { id: 7, height: 1600, bold: false, italic: false },
          paragraph,
          unit,
          'text',
          paragraph.text[unit],
          '16pt serif',
        ),
      );
    };
    const px = (16 * 96) / 72;
    assert.deepEqual(pair(tableCell), [0.55 * px, 0.32 * px]);
    assert.deepEqual(pair(null), [0.56 * px, 0.22 * px]);
    for (const key of ['hangul', 'latin'])
      assert.notDeepEqual(pair(tableCell, { [key]: { substitute: {} } }), pair(tableCell));
  }
});

test('한컴 윤고딕 230 셀은 지정한 외부 TTF일 때만 인쇄 장평과 글자 폭을 따른다', () => {
  const name = '한컴 윤고딕 230',
    face = { language: 'hangul', id: 0, name };
  const run = (metadata, tableCell) => {
    const width = createMeasuredFontWidth({
      format: metadata.format ?? 'hwp5',
      characterFontReferences: [{ id: 1, fontIds: Array(7).fill(0) }],
      characterFontMetrics: [{ id: 1, values: { ratio: Array(7).fill(90) } }],
      fontFaces: [face],
      fontFaceMetadata: [{ ...face, ...metadata, substitute: null }],
    });
    return width(
      { id: 1, height: 1400 },
      { text: '안', tableCell },
      0,
      'text',
      '안',
      '18.666666666666668px sans-serif',
    );
  };
  const hwpx = {
    format: 'hwpx',
    font: { face: name, type: 'TTF', isEmbedded: '0' },
    typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '3' },
  };
  const hwp5 = { attributes: 0x41, typeInfo: [2, 0, 6, 3, 2, 1, 1, 2, 1, 1] };
  const cell = { tableNode: 1, listNode: 3 };
  for (const meta of [hwpx, hwp5]) {
    assert.ok(Math.abs(run(meta, cell) * 0.9 * 75 - 1220) < 1e-7);
    assert.ok(Math.abs(run(meta) * 0.9 * 75 - 1083.6) < 1e-7);
  }
  assert.equal(run({ ...hwpx, typeInfo: { ...hwpx.typeInfo, proportion: '4' } }, cell), run(hwpx));
  assert.equal(run({ ...hwp5, attributes: 0x61, defaultName: 'Other' }, cell), run(hwp5));
});
