import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeHwpxFontFaceMetadata } from '../../js/hwpx-font-face-metadata.mjs';
import { decodeFontFaceMetadata } from '../../js/font-face-metadata.mjs';
import { createCharacterFontDisplay } from '../../web/preview/character-font-display.mjs';
const font = { face: '원래', type: 'REP', isEmbedded: 'true', binaryItemIDRef: null };
const sub = { face: '대체', type: 'TTF', isEmbedded: '0', binaryItemIDRef: '' };
const info = {
  familyType: 'FCAT_FUTURE',
  weight: '006',
  proportion: null,
  contrast: null,
  strokeVariation: null,
  armStyle: null,
  letterform: null,
  midline: null,
  xHeight: null,
};
const row = { format: 'hwpx', language: 'hangul', id: 0, font, substitute: sub, typeInfo: info };
const encode = (rows) => new TextEncoder().encode(JSON.stringify({ version: 1, fonts: rows }));

test('HWPX metadata keeps source types and absence instead of HWP5 synthesized bytes', () => {
  assert.deepEqual(decodeHwpxFontFaceMetadata(encode([row])), [row]);
  assert.deepEqual(
    decodeHwpxFontFaceMetadata(encode([{ ...row, substitute: null, typeInfo: null }])),
    [{ ...row, substitute: null, typeInfo: null }],
  );
  assert.throws(() => decodeFontFaceMetadata(encode([row])), /InvalidFontFaceMetadata/);
  for (const changed of [
    { ...row, format: 'hwp5' },
    { ...row, extra: 0 },
    { ...row, font: { ...font, type: 1 } },
    { ...row, typeInfo: { ...info, serif: '0' } },
    { ...row, substitute: { ...sub, face: '\ud800' } },
  ])
    assert.throws(
      () => decodeHwpxFontFaceMetadata(encode([changed])),
      /InvalidHwpxFontFaceMetadata/,
    );
});

test('HWPX explicit external TTF fallback is format-separated and embedded candidates are not pretended loaded', () => {
  const content = {
    fontFaces: [{ language: 'hangul', id: 0, name: '원래' }],
    characterFontReferences: [{ id: 9, fontIds: [0, null, null, null, null, null, null] }],
    fontFaceMetadata: [row],
  };
  const resolve = (substitute) =>
    createCharacterFontDisplay({ ...content, fontFaceMetadata: [{ ...row, substitute }] })(
      9,
      '가',
      0,
    );
  assert.equal(resolve(sub), '"원래", "대체"');
  assert.equal(resolve({ ...sub, isEmbedded: 'false' }), '"원래", "대체"');
  for (const isEmbedded of [null, '', '1', 'true', 'unknown'])
    assert.equal(resolve({ ...sub, isEmbedded }), '"원래"');
  for (const type of [null, '', 'HFT', 'REP', 'FUTURE'])
    assert.equal(resolve({ ...sub, type }), '"원래"');
  assert.equal(resolve({ ...sub, face: '' }), '"원래"');
});

test('Korean Myeongjo fallback respects declared substitutes, language and source identity', () => {
  const fallback = '"함초롬바탕", "HCR Batang", "AppleMyungjo", "Batang", "Noto Serif CJK KR"';
  for (const format of ['hwp5', 'hwpx']) {
    const content = {
      format,
      fontFaces: [
        { language: 'hangul', id: 1, name: '휴먼명조' },
        { language: 'hangul', id: 2, name: '휴먼고딕' },
        { language: 'latin', id: 3, name: 'HCI Poppy' },
        { language: 'other', id: 1, name: '한양신명조' },
      ],
      fontFaceMetadata: [
        {
          language: 'hangul',
          id: 1,
          format,
          substitute:
            format === 'hwp5'
              ? { kind: 1, name: '문서 글꼴' }
              : { type: 'TTF', isEmbedded: 'false', face: '문서 글꼴' },
        },
      ],
      characterFontReferences: [
        { id: 4, fontIds: [1, 3, 0, 0, 1, 0, 0] },
        { id: 5, fontIds: [2, 3, 0, 0, 1, 0, 0] },
      ],
    };
    const snapshot = structuredClone(content);
    const face = createCharacterFontDisplay(content);
    assert.equal(face(4, '누리', 0), '"휴먼명조", "문서 글꼴", ' + fallback);
    assert.equal(face(4, '2018', 0), '"HCI Poppy", ' + fallback);
    assert.equal(face(5, '2018', 0), '"HCI Poppy"');
    assert.equal(face(5, '누리', 0), '"휴먼고딕"');
    assert.equal(face(4, '\u{f0001}', 0), '"한양신명조"');
    assert.deepEqual(content, snapshot);
    content.fontFaces[0].name = 'HY신명조';
    const sub = content.fontFaceMetadata[0].substitute;
    if (format === 'hwp5') sub.name = 'Batang';
    else sub.face = 'Batang';
    const css = createCharacterFontDisplay(content)(4, '글', 0);
    assert.ok(css.startsWith('"HY신명조", "Batang", "함초롬바탕"'));
    assert.equal(css.match(/"Batang"/g).length, 1);
    content.fontFaces[0].name = '휴먼명조, Arial';
    assert.equal(createCharacterFontDisplay(content)(4, '글', 0), '"휴먼명조, Arial", "Batang"');
  }
});

test('한컴바탕의 한글 글꼴에만 문서 이름 뒤에 명조 계열을 더한다', () => {
  for (const format of ['hwp5', 'hwpx'])
    for (const name of ['한컴바탕', 'Haansoft Batang', '바탕']) {
      const metadata =
        format === 'hwpx'
          ? {
              font: { face: name, type: 'TTF', isEmbedded: '0' },
              typeInfo: { familyType: 'FCAT_GOTHIC', weight: '6', proportion: '0' },
            }
          : {
              attributes: 0x61,
              defaultName: name === '바탕' ? 'Batang' : 'Haansoft Batang',
              typeInfo: [2, 3, 6, 0, 1, 1, 1, 1, 1, 1],
            };
      const face = (change = {}) =>
        createCharacterFontDisplay({
          format,
          fontFaces: ['hangul', 'latin'].map((language) => ({ language, id: 0, name })),
          characterFontReferences: [{ id: 7, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
          fontFaceMetadata: ['hangul', 'latin'].map((language) => ({
            format,
            language,
            id: 0,
            substitute: null,
            ...metadata,
            ...change,
          })),
        });
      const declared = '"' + name + '"';
      assert.equal(
        face()(7, '글', 0),
        declared + ', "함초롬바탕", "HCR Batang", "AppleMyungjo", "Batang", "Noto Serif CJK KR"',
      );
      assert.equal(face()(7, 'x', 0), declared);
      const substitute =
        format === 'hwpx'
          ? { type: 'TTF', face: '지정', isEmbedded: '0' }
          : { kind: 1, name: '지정' };
      assert.equal(face({ substitute })(7, '글', 0), declared + ', "지정"');
      for (const change of format === 'hwpx'
        ? [
            { font: { ...metadata.font, isEmbedded: '1' } },
            { font: { ...metadata.font, binaryItemIDRef: 'FONT1' } },
            { font: { ...metadata.font, type: 'HFT' } },
            { typeInfo: null },
          ]
        : [
            { attributes: 0x62 },
            { defaultName: name === '바탕' ? 'Haansoft Batang' : 'Batang' },
            { typeInfo: [] },
          ])
        assert.equal(face(change)(7, '글', 0), declared);
    }
});

test('the unembedded medium Sinmyeong HFT falls back to a serif face only for Hangul', () => {
  const name = '신명 중명조';
  for (const format of ['hwpx', 'hwp5']) {
    const hangul = { language: 'hangul', id: 0 };
    const metadata =
      format === 'hwpx'
        ? { format, font: { type: 'HFT', face: name, isEmbedded: '0' } }
        : {
            attributes: 66,
            substitute: null,
            defaultName: null,
            typeInfo: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0],
          };
    const face = (patch = {}) =>
      createCharacterFontDisplay({
        format,
        fontFaces: [
          { ...hangul, name },
          { language: 'latin', id: 0, name: 'HCI Poppy' },
        ],
        fontFaceMetadata: [{ ...hangul, ...metadata, ...patch }],
        characterFontReferences: [{ id: 5, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
      });
    assert.match(
      face()(5, '국어', 0),
      /^"신명 중명조", "함초롬바탕", "HCR Batang", "AppleMyungjo"/,
    );
    assert.equal(face()(5, '123', 0), '"HCI Poppy"');
    assert.equal(face({ substitute: {} })(5, '국어', 0), '"신명 중명조"');
    const override =
      format === 'hwpx' ? { font: { ...metadata.font, isEmbedded: '1' } } : { attributes: 65 };
    assert.equal(face(override)(5, '국어', 0), '"신명 중명조"');
  }
});

test('한글 기본 글꼴만 선언한 HWPX는 영문 0번에 표시용 기본 글꼴을 쓴다', () => {
  const hangul = { language: 'hangul', id: 0, name: '함초롬바탕' };
  const content = {
    format: 'hwpx',
    fontFaces: [hangul],
    characterFontReferences: [{ id: 4, fontIds: [0, 0, 0, 0, 0, 0, 0] }],
  };
  const before = structuredClone(content);
  const face = createCharacterFontDisplay(content);
  assert.equal(face(4, '0', 0), '"함초롬돋움"');
  assert.equal(face(4, '한', 0), '"함초롬바탕"');
  assert.equal(face(5, '0', 0), null);
  assert.deepEqual(content, before);
  const latin = { language: 'latin', id: 0, name: 'Arial' };
  const digit = (other) => createCharacterFontDisplay({ ...content, ...other })(4, '0', 0);
  assert.equal(digit({ fontFaces: [hangul, latin] }), '"Arial"');
  assert.equal(digit({ fontFaces: [hangul, { ...latin, language: 'symbol' }] }), null);
  assert.equal(digit({ fontFaces: [{ ...hangul, id: 3 }] }), null);
  assert.equal(digit({ characterFontReferences: [{ id: 4, fontIds: [0, 1] }] }), null);
  assert.equal(digit({ format: 'hwp5' }), null);
});
