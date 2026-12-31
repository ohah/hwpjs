// 문단 모양의 "글꼴에 어울리는 줄 높이"가 줄 높이와 글자 자리를 정하는지 봅니다.
import assert from 'node:assert/strict';
import test from 'node:test';
import { hwp5ParagraphGeometry } from '../../web/preview/hwp5-paragraph-geometry.mjs';
import { hwpxParagraphGeometry } from '../../web/preview/hwpx-paragraph-geometry.mjs';
import { createPreviewTextMeasure } from '../../web/preview/preview-text-measure.mjs';
import { attachRowBaselines, lineItemDescriber } from '../../web/preview/row-baseline.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';
import { layoutContent } from '../../web/preview/layout.mjs';
import { nextTextRow } from '../../web/preview/next-text-row.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, String(actual));
const context = {
  measureText: () => ({ width: 7, actualBoundingBoxAscent: 30, actualBoundingBoxDescent: 9 }),
};
const style = (name, extra = {}) =>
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
      ...extra,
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

test('external HFT Latin and Hangul runs use different lines in the same table cell', () => {
  const name = '한양중고딕';
  const font = { type: 'HFT', face: name, isEmbedded: '0', binaryItemIDRef: null };
  const xml = { format: 'hwpx', font, substitute: null };
  const binary = { attributes: 66, typeInfo: [2, ...Array(9).fill(0)], substitute: null };
  const configured = (metadata) =>
    style(name, {
      format: metadata.format ?? 'hwp5',
      fontFaceMetadata: ['hangul', 'latin'].map((language) => ({ language, id: 0, ...metadata })),
    });
  const cell = { ...paragraph('가1A나', { fontLineHeight: true }), tableCell: true };
  const named = { ...binary, attributes: 0x62, defaultName: 'HY Junggothic' };
  for (const metadata of [xml, binary, named, { ...named, defaultName: 'HY JungGothic' }]) {
    const fontAt = configured(metadata);
    const measure = createPreviewTextMeasure(context, fontAt, { projectionMemo: true });
    const off = { ...cell, paragraphShape: {} };
    near(measure('1', off, 1, 'text').height, 20);
    near(measure('가', cell, 0, 'text').height, 20);
    near(measure('1', cell, 1, 'text').height, 26);
    near(measure('A', cell, 2, 'text').height, 26);
    near(fontAt.fontLine(cell, 1).ascent, 21.4);
    near(measure('나', cell, 3, 'text').height, 20);
    for (const ch of [' ', '.', ',', '·', '\u2007', '\u00a0']) {
      const mixed = paragraph('가' + ch + '나', cell.paragraphShape);
      near(measure(ch, mixed, 1, 'text').height, ['\u2007', '\u00a0'].includes(ch) ? 20 : 26);
    }
    near(measure('', paragraph('', cell.paragraphShape), 0, 'text').height, 20);
    near(measure('1', off, 1, 'text').height, 20);
  }
  for (const metadata of [
    { ...xml, font: { ...font, isEmbedded: '1' } },
    { ...xml, font: { ...font, binaryItemIDRef: 'font1' } },
    { ...xml, font: { ...font, type: 'TTF' } },
    { ...xml, substitute: { type: 'TTF', face: '다른 글꼴', isEmbedded: '0' } },
    { ...binary, attributes: 65 },
    { ...binary, substitute: { kind: 1, name: '다른 글꼴' } },
    { ...binary, typeInfo: [] },
    { ...named, attributes: 0x61 },
    { ...named, attributes: 0x42 },
    { ...named, defaultName: '다른 글꼴' },
    { ...named, substitute: { kind: 1, name: '다른 글꼴' } },
    { ...named, typeInfo: [2, 1, ...Array(8).fill(0)] },
  ]) {
    assert.equal(configured(metadata).fontLine(cell, 1), null);
  }
  assert.equal(style(name).fontLine(cell, 1), null);
});

test('a narrow cell must contain the full last glyph even with negative character spacing', () => {
  const name = '한양중고딕';
  const xml = { format: 'hwpx', font: { face: name, type: 'HFT', isEmbedded: '0' } };
  const binary = { attributes: 66, typeInfo: [2, ...Array(9).fill(0)], substitute: null };
  for (const source of [xml, binary]) {
    const format = source.format ?? 'hwp5';
    for (const percent of [-11, 0]) {
      const fontAt = style(name, {
        format,
        characterShapes: [{ id: 0, height: 1100, bold: false, italic: false }],
        characterFontMetrics: [{ id: 0, values: { spacing: Array(7).fill(percent) } }],
        fontFaceMetadata: ['hangul', 'latin'].map((language) => ({ language, id: 0, ...source })),
      });
      const measure = createPreviewTextMeasure(context, fontAt, { projectionMemo: true });
      // One 4-HWPUNIT step on either side of a Viewer line boundary.
      for (const [text, room] of percent === 0
        ? [
            ['-123,753', 4420],
            ['123,753', 3908],
            ['-123.753', 4432],
            ['1234567', 4228],
          ]
        : [
            ['120만\u2007원', 3932],
            ['120만 원', 4176],
            ['120만원', 3688],
            ['가나다라', 4040],
            ['1234567', 3820],
          ]) {
        const cell = { ...paragraph(text, { spacingFormat: format }), tableCell: true };
        for (const available of [room - 4, room]) {
          const width = available / 75;
          const rows = layoutContent({ format, paragraphs: [cell] }, width, measure, 10, {
            documentBody: true,
          }).rows;
          assert.equal(rows.length, available === room ? 1 : 2, format + text + available);
          assert.equal(rows.map((r) => r.text).join(''), text);
          assert.equal(nextTextRow(cell, 0, width, measure).endUnit, rows[0].endUnit);
          if (available === room) near(rows[0].boundaries.at(-1).x, width);
        }
      }
    }
  }
});

test('the external HFT Human Myeongjo and Poppy pair prints Hangul in HCR Batang', () => {
  const faces = [
    { language: 'hangul', id: 0, name: '휴먼명조' },
    { language: 'latin', id: 0, name: 'HCI Poppy' },
  ];
  const width = (format, bold, change) => {
    const metadata = faces.map(({ language, id, name }) => ({
      language,
      id,
      ...(format === 'hwpx'
        ? { format, font: { face: name, type: 'HFT', isEmbedded: '0' }, substitute: null }
        : { attributes: 66, typeInfo: Array(10).fill(0), substitute: null }),
    }));
    change?.(metadata);
    const fontAt = style('휴먼명조', {
      format,
      fontFaces: faces,
      fontFaceMetadata: metadata,
      characterShapes: [{ id: 0, height: 1500, bold, italic: false }],
    });
    return createPreviewTextMeasure(context, fontAt)('창', paragraph('창', {}), 0, 'text').width;
  };
  for (const format of ['hwpx', 'hwp5']) {
    for (const bold of [false, true]) near(width(format, bold), 19.4);
    for (const i of [0, 1]) {
      near(
        width(format, false, (rows) => {
          rows[i].substitute = { name: '다른 글꼴' };
        }),
        20,
      );
    }
  }
  const named = (rows) => {
    for (const [i, row] of rows.entries()) {
      row.attributes = 0x62;
      row.defaultName = i === 0 ? 'Human Myeongjo' : 'HCI Poppy';
      row.typeInfo[0] = 1;
    }
  };
  for (const bold of [false, true]) near(width('hwp5', bold, named), 19.4);
  for (const i of [0, 1]) {
    for (const change of [
      { defaultName: 'Some other font' },
      { substitute: { name: '다른 글꼴' } },
      { typeInfo: [1, 0, 2, 0, 0, 0, 0, 0, 0, 0] },
    ]) {
      near(
        width('hwp5', false, (rows) => {
          named(rows);
          Object.assign(rows[i], change);
        }),
        20,
      );
    }
  }
  near(
    width('hwpx', false, (rows) => {
      rows[1].font.isEmbedded = '1';
    }),
    20,
  );
});

test('a Batang dot operator in a cell keeps a full syllable advance before the next word', () => {
  const faces = ['휴먼명조', 'HCI Poppy', '한양신명조'].map((name, i) => ({
    language: ['hangul', 'latin', 'symbol'][i],
    id: 0,
    name,
  }));
  const cell = { ...paragraph('∙공', {}), tableCell: true };
  for (const format of ['hwpx', 'hwp5']) {
    for (const percent of [0, -6]) {
      const metadata = faces.map(({ language, name, id }) => ({
        language,
        id,
        substitute: null,
        ...(format === 'hwpx'
          ? { format, font: { type: 'HFT', face: name, isEmbedded: '0' } }
          : { attributes: 66, typeInfo: Array(10).fill(0) }),
      }));
      const measure = () =>
        createPreviewTextMeasure(
          context,
          style('', {
            format,
            fontFaces: faces,
            fontFaceMetadata: metadata,
            characterShapes: [{ id: 0, height: 1200, bold: false, italic: false }],
            characterFontMetrics: [
              { id: 0, values: { ratio: Array(7).fill(95), spacing: Array(7).fill(percent) } },
            ],
          }),
        );
      const dot = measure()('∙', cell, 0, 'text');
      near(dot.width, (1200 * 0.95 * 0.97) / 75);
      const actual = (dot.advance ?? dot.width) * 75;
      assert.ok(Math.abs(actual - (percent === 0 ? 1104 : 1044)) < 6);
      metadata[2].substitute = { name: '대체' };
      assert.notEqual(measure()('∙', cell, 0, 'text').width, dot.width);
    }
  }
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

test('HFT 표 셀은 영문과 한글 뒤 괄호의 자간을 적용하고 맨 끝 글자 폭은 남긴다', () => {
  const faces = ['휴먼명조', 'HCI Poppy', '한양신명조'].map((name, i) => ({
    language: ['hangul', 'latin', 'symbol'][i],
    id: 0,
    name,
  }));
  for (const format of ['hwpx', 'hwp5']) {
    const metadata = faces.map(({ language, name, id }) => ({
      language,
      id,
      substitute: null,
      ...(format === 'hwpx'
        ? { format, font: { type: 'HFT', face: name, isEmbedded: '0' } }
        : { attributes: 66, typeInfo: Array(10).fill(0) }),
    }));
    const measure = (
      text,
      { tableCell = true, bold = false, italic = false, height = 1100, spacing = -12 } = {},
    ) => {
      const font = style('', {
        format,
        fontFaces: faces,
        fontFaceMetadata: metadata,
        characterShapes: [{ id: 0, height, bold, italic }],
        characterFontMetrics: [
          { id: 0, values: { ratio: Array(7).fill(100), spacing: Array(7).fill(spacing) } },
        ],
      });
      const run = createPreviewTextMeasure(context, font);
      const row = { ...paragraph(text, {}), tableCell };
      return Array.from(text, (ch, i) => run(ch, row, i, 'text'));
    };
    const extent = (text) =>
      measure(text).reduce(
        (left, size, i) =>
          left + (i === text.length - 1 ? size.width : (size.advance ?? size.width)),
        0,
      ) * 75;
    near(extent('Network Controller'), 9172);
    near(extent('◦ Document FULL 매뉴얼 1SET(CD-TITLE포함)'), 22528);
    const [first] = measure('N');
    assert.equal(first.fitGlyph, true);
    near(first.width * 75, 808);
    near(first.advance * 75, 712);
    const model = measure('Compaq P-7000', { height: 900, spacing: 0 });
    assert.equal(model[0].fitGlyph, true);
    near(model.reduce((sum, size) => sum + size.width, 0) * 75, 7002);
    for (const changes of [{ tableCell: false }, { bold: true }, { italic: true }])
      assert.notEqual(measure('N', changes)[0].width, first.width);
    for (const i of [0, 1]) {
      metadata[i].substitute = { name: '대체' };
      assert.notEqual(measure('N')[0].width, first.width);
      metadata[i].substitute = null;
    }
    if (format === 'hwpx') {
      metadata[1].font.isEmbedded = '1';
      assert.notEqual(measure('N')[0].width, first.width);
    }
    // An external TTF for Hangul paired with HCI Poppy uses HCRBatang-Bold.
    if (format === 'hwpx') {
      metadata[1].font.isEmbedded = '0';
      metadata[0].font.type = 'TTF';
      metadata[0].typeInfo = { familyType: 'FCAT_GOTHIC', proportion: '4' };
    } else {
      metadata[0].attributes = 65;
      metadata[0].typeInfo = [2, 0, 5, 4, 0, 1, 1, 1, 1, 1];
    }
    const body = { height: 1500, spacing: -7, tableCell: false };
    const letters = measure('KIST:~/가/나', body);
    for (const [index, em] of [
      [0, 0.66],
      [1, 0.305],
      [2, 0.627],
      [3, 0.664],
      [4, 0.32],
      [5, 0.55],
      [6, 0.55],
      [8, 0.55],
    ])
      near(letters[index].width, 20 * em);
    const units = measure('km-22.4%o', body);
    for (const [index, em] of [
      [0, 0.582],
      [1, 0.907],
      [2, 0.55],
      [7, 0.83],
      [8, 0.588],
    ])
      near(units[index].width, 20 * em);
    near(measure('가/나', { ...body, bold: true })[1].width, 11);
    for (const meta of metadata.slice(0, 2)) {
      meta.substitute = { name: '대체' };
      assert.notEqual(measure('K', body)[0].width, 13.2);
      meta.substitute = null;
    }
    const options = { bold: true, height: 1500, spacing: -10 };
    const [syllable, digit, mark] = measure('가1.', options);
    near(syllable.width * 75, 1456);
    near(syllable.advance * 75, 1312);
    assert.equal(syllable.fitGlyph, true);
    near(digit.width * 75, 824);
    near(mark.width * 75, 480);
    for (const changes of [{ tableCell: false }, { bold: false }, { italic: true }])
      assert.notEqual(measure('가', { ...options, ...changes })[0].width, syllable.width);
    for (const i of [0, 1]) {
      metadata[i].substitute = { name: '대체' };
      assert.notEqual(measure('가', options)[0].width, syllable.width);
      metadata[i].substitute = null;
    }
  }
});

test('바탕 본문의 글자 폭과 자간을 각각 4단위로 반올림한다', () => {
  for (const format of ['hwpx', 'hwp5']) {
    const faces = ['hangul', 'latin'].map((language) => ({ language, name: '바탕', id: 0 }));
    const meta = faces.map((f) => ({
      ...f,
      substitute: null,
      ...(format === 'hwpx'
        ? {
            format,
            font: { type: 'TTF', face: '바탕', isEmbedded: '0' },
            typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
          }
        : { attributes: 65, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] }),
    }));
    const run = (spacing, bold = false, cell = false, height = 1400, text = '가0.') => {
      const font = style('', {
        format,
        fontFaces: faces,
        fontFaceMetadata: meta,
        characterShapes: [{ id: 0, height, bold, italic: false }],
        characterFontMetrics: [
          { id: 0, values: { ratio: Array(7).fill(100), spacing: Array(7).fill(spacing) } },
        ],
      });
      const read = createPreviewTextMeasure(context, font);
      const row = { ...paragraph(text, {}), tableCell: cell };
      return Array.from(row.text, (ch, i) => {
        const size = read(ch, row, i, 'text');
        return 75 * (size.advance ?? size.width);
      });
    };
    for (const [percent, expected] of [
      [0, [1360, 772, 448]],
      [-9, [1236, 704, 408]],
      [-11, [1212, 688, 400]],
      [7, [1456, 828, 480]],
    ])
      run(percent, percent === -11).forEach((actual, i) => near(actual, expected[i]));
    // At 12 pt a half step in the letter n rounds up. Rounding the
    // whole word instead can pull "means);" onto the preceding line.
    const units = (word) => run(0, false, false, 1200, word).reduce((a, b) => a + b, 0);
    near(units('n'), 764);
    near(units('means);'), 4544);
    near(units('30°와'), 2832);
    near(units('분말소화기;'), 6204);
    if (format === 'hwp5') {
      for (const face of meta) {
        face.attributes = 0x61;
        face.defaultName = 'Batang';
        face.typeInfo[1] = 3;
      }
      run(-9).forEach((actual, i) => near(actual, [1236, 704, 408][i]));
      meta[0].defaultName = 'BatangChe';
      near(run(0)[0], 1400);
      meta[0].defaultName = 'Batang';
    }
    near(run(0, false, true)[0], 1400);
    meta[0].substitute = { name: '대체' };
    near(run(0)[0], 1400);
  }
});

test('표 안의 외부 바탕은 한글과 영문 글꼴을 모두 확인한 뒤 인쇄 폭을 쓴다', () => {
  for (const format of ['hwpx', 'hwp5']) {
    const faces = ['hangul', 'latin'].map((language) => ({ language, id: 0, name: '바탕' }));
    const metadata = faces.map((face) => ({
      ...face,
      substitute: null,
      ...(format === 'hwpx'
        ? {
            format,
            font: { type: 'TTF', face: face.name, isEmbedded: '0' },
            typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
          }
        : { attributes: 65, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] }),
    }));
    function units(overrides = {}, fontFaceMetadata = metadata) {
      const font = style('', {
        format,
        fontFaces: faces,
        fontFaceMetadata,
        characterShapes: [{ id: 0, height: 1000, bold: false, italic: false, ...overrides }],
      });
      const read = createPreviewTextMeasure(context, font);
      const row = { ...paragraph('1.소요', {}), tableCell: true };
      return Array.from(row.text, (ch, i) => 75 * read(ch, row, i, 'text').width);
    }
    units().forEach((v, i) => near(v, [550, 320, 970, 970][i]));
    for (const altered of [
      units({ italic: true }),
      units({ bold: true }),
      units({}, metadata.slice(0, 1)),
    ])
      assert.ok(Math.abs(altered[2] - 970) > 1);
    if (format === 'hwpx') metadata[0].font.isEmbedded = '1';
    else metadata[0].attributes = 1;
    assert.ok(Math.abs(units()[2] - 970) > 1);
  }
});

test('외부 고딕 TTF Batang은 웹 글꼴 대신 인쇄된 영문 폭으로 줄을 나눈다', () => {
  for (const format of ['hwpx', 'hwp5']) {
    const face = { language: 'latin', id: 0, name: 'Batang' };
    const meta = {
      ...face,
      substitute: null,
      ...(format === 'hwpx'
        ? {
            format,
            font: { type: 'TTF', face: 'Batang', isEmbedded: '0' },
            typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
          }
        : { attributes: 65, typeInfo: [2, 0, 6, 0, 0, 1, 1, 1, 1, 1] }),
    };
    const run = (italic = false, tableCell = false) => {
      const font = style('', {
        format,
        fontFaces: [face],
        fontFaceMetadata: [meta],
        characterShapes: [{ id: 0, height: 1000, bold: false, italic }],
      });
      const read = createPreviewTextMeasure(context, font);
      const row = { ...paragraph('htm', {}), tableCell };
      return Array.from(row.text, (ch, i) => 75 * read(ch, row, i, 'text').width);
    };
    for (const cell of [false, true])
      run(false, cell).forEach((v, i) => near(v, [594, 349, 919][i]));
    const fallsBack = (italic = false) => assert.ok(Math.abs(run(italic)[0] - 594) > 1);
    fallsBack(true);
    if (format === 'hwp5') {
      meta.attributes = 0x61;
      meta.typeInfo[1] = 3;
      meta.defaultName = 'BatangChe';
      fallsBack();
      meta.defaultName = 'Batang';
      run().forEach((v, i) => near(v, [594, 349, 919][i]));
    }
    meta.substitute = { name: '대체' };
    fallsBack();
    meta.substitute = null;
    if (format === 'hwpx') meta.font.isEmbedded = '1';
    else meta.typeInfo[3] = 9;
    fallsBack();
  }
});

test('한글과 영문에 함께 지정한 한양신명조 HFT의 본문과 표 줄 끝을 맞춘다', () => {
  const name = '한양신명조';
  const xml = {
    format: 'hwpx',
    font: { type: 'HFT', face: name, isEmbedded: '0' },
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
  const raw = { attributes: 0x42, typeInfo: [1, ...Array(9).fill(0)] };
  const named = { ...raw, attributes: 0x62, defaultName: 'HY Sinmyeongjo' };
  function measure(
    meta,
    {
      latin = meta,
      hangul = meta,
      tableCell = true,
      bold = false,
      italic = false,
      height = 1200,
      ratio = 100,
      spacing = 0,
      drawingText = false,
    } = {},
  ) {
    const font = style(name, {
      format: meta.format ?? 'hwp5',
      characterShapes: [{ id: 0, height, bold, italic }],
      fontFaceMetadata: [
        { language: 'hangul', id: 0, substitute: null, ...hangul },
        { language: 'latin', id: 0, substitute: null, ...latin },
        { language: 'other', id: 0, substitute: null, ...meta },
      ],
      characterFontMetrics: [
        { id: 0, values: { ratio: Array(7).fill(ratio), spacing: Array(7).fill(spacing) } },
      ],
    });
    const run = createPreviewTextMeasure(context, font);
    return (text, lineWidth) => {
      const row = { ...paragraph(text, {}), tableCell, drawingText };
      if (lineWidth) return nextTextRow(row, 0, lineWidth / 75, run).endUnit;
      return Array.from(text, (ch, i) => run(ch, row, i, 'text').width * 75);
    };
  }
  for (const meta of [raw, named, xml]) {
    const widths = measure(meta);
    const line = '1.1.1 수면비행선박은 비행기와 선박의 중간형태로 구조는 수상 및 수면 위 대기';
    const units = (text) => widths(text).reduce((a, b) => a + b, 0);
    assert.ok(units(line) <= 44008);
    assert.ok(units(line + ' 중') > 44008);
    for (const [i, actual] of widths('가1.)A').entries())
      near(actual, [1164, 660, 384, 384, 848][i]);
    near(widths('cd/m')[2], 660);
    near(units('7:1'), 1704);
    near(units('85.65cd/m'), 6152);
    assert.notEqual(
      measure(meta, { latin: { ...meta, substitute: { name: '대체' } } })('cd/m')[2],
      660,
    );
    const numbers = measure(meta, { height: 1100, ratio: 90, spacing: -10 });
    assert.equal(numbers('2,223', 2267), 4);
    assert.equal(numbers('2,223', 2292), 5);
    for (const [i, actual] of widths('가「나」｢다｣').entries())
      near(actual, [1164, 600, 1164, 600, 584, 1164, 584][i]);
    const law = '  수면비행선박을 건조하고자 하는 자는「선박안전법 시행규칙｣ 제29조에 따른 도면';
    assert.equal(widths(law, 44508), law.length - 1);
    const prose = measure(meta, { tableCell: false, ratio: 95, spacing: -3 });
    near(prose('가')[0], 1164 * 0.95);
    assert.equal(prose('가나다', 3216), 3);
    assert.equal(prose('가나다', 3215), 2);
    for (const change of [
      { bold: true },
      { italic: true },
      { tableCell: false, drawingText: true },
      { tableCell: false, latin: { ...meta, substitute: { name: '대체' } } },
      { latin: { ...meta, substitute: { name: '대체' } } },
    ])
      assert.notEqual(measure(meta, change)('가')[0], widths('가')[0]);
  }
  for (const meta of [
    { ...named, defaultName: '다른 글꼴' },
    { ...raw, typeInfo: [2, ...Array(9).fill(0)] },
    { ...xml, font: { ...xml.font, isEmbedded: '1' } },
    { ...xml, font: { ...xml.font, binaryItemIDRef: 'ref' } },
    { ...xml, typeInfo: { ...xml.typeInfo, weight: '6' } },
  ])
    assert.notEqual(measure(meta)('가')[0], 1164);
});

test('같은 이름의 휴먼명조 HFT를 대체 지정한 TTF 본문의 줄 경계', () => {
  const faces = [
    { language: 'hangul', id: 0, name: '휴먼명조' },
    { language: 'latin', id: 0, name: 'HCI Poppy' },
  ];
  const text = '관광형';
  const body = paragraph(text, {});
  for (const format of ['hwpx', 'hwp5']) {
    const measure = (change, bold = false, italic = false) => {
      const metadata = faces.map(({ language, id, name }, index) => ({
        language,
        id,
        ...(format === 'hwpx'
          ? {
              format,
              font: { face: name, type: index ? 'HFT' : 'TTF', isEmbedded: '0' },
              substitute: index ? null : { face: name, type: 'HFT', isEmbedded: '0' },
              typeInfo: index ? null : { familyType: 'FCAT_GOTHIC', proportion: '4' },
            }
          : {
              attributes: index ? 0x42 : 0xc1,
              typeInfo: index ? Array(10).fill(0) : [2, 0, 5, 4, 0, 1, 1, 1, 1, 1],
              substitute: index ? null : { kind: 2, name },
            }),
      }));
      change?.(...metadata);
      const fontAt = style('휴먼명조', {
        format,
        fontFaces: faces,
        fontFaceMetadata: metadata,
        characterShapes: [{ id: 0, height: 1500, bold, italic }],
      });
      return createPreviewTextMeasure(context, fontAt);
    };
    for (const bold of [false, true]) {
      const m = measure(null, bold);
      near(m('관', body, 0, 'text').width, 19.4);
      assert.equal(nextTextRow(body, 0, 58.3, m).endUnit, 3);
      assert.equal(nextTextRow(body, 0, 58.1, m).endUnit, 2);
    }
    for (const extra of [{ tableCell: true }, { drawingText: true }])
      near(measure()('관', { ...body, ...extra }, 0, 'text').width, 20);
    near(measure(null, false, true)('관', body, 0, 'text').width, 20);
    const changes =
      format === 'hwpx'
        ? [
            (a) => (a.font.isEmbedded = '1'),
            (a) => (a.substitute.face = '바탕'),
            (a) => (a.substitute.type = 'TTF'),
            (a) => (a.substitute.isEmbedded = '1'),
            (a) => (a.substitute.binaryItemIDRef = 'Bin1'),
            (a) => (a.typeInfo.proportion = '0'),
            (_, b) => (b.font.type = 'TTF'),
          ]
        : [
            (a) => (a.attributes = 0xe1),
            (a) => (a.substitute.kind = 1),
            (a) => (a.substitute.name = '바탕'),
            (a) => (a.typeInfo[3] = 0),
            (_, b) => (b.attributes = 0x41),
          ];
    for (const change of changes) near(measure(change)('관', body, 0, 'text').width, 20);
  }
});
