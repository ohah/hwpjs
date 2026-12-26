import test from 'node:test';
import assert from 'node:assert/strict';
import { decodeCharacterCompositions } from '../../js/character-composition-wire.mjs';
import { attachCharacterCompositions } from '../../web/preview/character-composition-content.mjs';
import {
  compositionPlan,
  paintComposition,
} from '../../web/preview/character-composition-paint.mjs';
import { inlineTableHostAnchors } from '../../web/preview/inline-table-host-anchors.mjs';
import { placePageNumberGlyph } from '../../web/preview/page-number-glyphs.mjs';
import { compareVersions } from '../../web/preview/file-version.mjs';
import { oldHangulSyllable } from '../../web/preview/old-hangul-glyph.mjs';
import { createTextStyle } from '../../web/preview/text-style.mjs';

const encode = (value) => new TextEncoder().encode(JSON.stringify(value));
const hwpx = {
  node: 9,
  paragraph: 2,
  anchor_unit: 1,
  text: '12',
  frame: 'SHAPE_CIRCLE',
  size_steps: -3,
  overlap: false,
  char_shape: null,
};
const { node, anchor_unit, ...rest } = hwpx;
const hwp5 = { ...rest, control_node: node, current_unit: anchor_unit, paragraph: 1, frame: 4 };

test('both formats give a paragraph the characters that stand in its text', () => {
  for (const [row, frame] of [
    [hwpx, 'SHAPE_CIRCLE'],
    [hwp5, 'SHAPE_REVERSAL_RECTANGLE'],
  ]) {
    const [decoded] = decodeCharacterCompositions(encode([row]));
    const content = {
      paragraphs: [
        { section: 0, paragraph: 0, text: '가' },
        {
          section: 0,
          paragraph: 1,
          text: '나\ufffc다',
          sourceOffsets: [
            { at: 0, source: 0 },
            { at: 2, source: 9 },
          ],
        },
      ],
    };
    attachCharacterCompositions({ characterCompositions: () => [decoded, decoded] }, content);
    assert.equal(content.paragraphs[0].compositions, undefined);
    assert.deepEqual(content.paragraphs[1].compositions, [
      { unit: 1, text: '12', frame, sizeSteps: -3, overlap: false },
    ]);
  }
  // A place that does not hold the mark of a control keeps its text.
  const moved = { paragraphs: [{ section: 0, paragraph: 1, text: '나다라' }] };
  attachCharacterCompositions({ characterCompositions: () => [hwpx] }, moved);
  assert.equal(moved.paragraphs[0].compositions, undefined);
  assert.throws(
    () => decodeCharacterCompositions(encode([{ ...hwpx, size_steps: 'x' }])),
    /InvalidCharacterCompositions/,
  );
});

test('pieces of Hancom fonts make one number in one frame', () => {
  const plan = (text, extra = {}) =>
    compositionPlan({ text, frame: 'CHAR', sizeSteps: -3, overlap: true, ...extra }, 20);
  const pieces = (...codes) => String.fromCodePoint(...codes);
  assert.deepEqual(
    [plan(pieces(0xf02b6)).frame, plan(pieces(0xf02b6)).letters],
    ['SHAPE_RECTANGLE', ['6']],
  );
  assert.deepEqual(plan(pieces(0xf02ba, 0xf02c5)).letters, ['12']);
  assert.deepEqual(
    [plan(pieces(0xf0289, 0xf0292)).frame, plan(pieces(0xf0289, 0xf0292)).letters],
    ['SHAPE_CIRCLE', ['10']],
  );
  // Other characters lie over each other, or beside each other in a frame at the set size.
  assert.deepEqual(plan('가나').letters, ['가', '나']);
  assert.equal(plan('③').size, 20);
  const framed = plan('12', { frame: 'SHAPE_REVERSAL_CIRCLE', overlap: false });
  assert.deepEqual(framed.letters, ['12']);
  assert.ok(Math.abs(framed.size - 20 * 0.7 * 0.9) < 1e-9);
});

test('a reversed frame is filled and its letters are white', () => {
  const calls = [];
  const state = { fillStyle: '#123456', font: 'bold 20px Batang' };
  const ctx = new Proxy(state, {
    get: (target, key) =>
      key in target
        ? target[key]
        : key === 'measureText'
          ? (text) => ({ width: text.length * 10 })
          : (...args) => calls.push([key, target.fillStyle, target.font, ...args]),
  });
  paintComposition(
    ctx,
    5,
    6,
    compositionPlan(
      { text: '3', frame: 'SHAPE_REVERSAL_RECTANGLE', sizeSteps: 0, overlap: false },
      20,
    ),
  );
  assert.equal(calls.find(([name]) => name === 'fill')[1], '#123456');
  const letter = calls.find(([name]) => name === 'fillText');
  assert.deepEqual([letter[1], letter[2], letter[3]], ['#ffffff', 'bold 18px Batang', '3']);
  assert.ok(!calls.some(([name]) => name === 'stroke'));
});

test('a composition is a letter of a line that also holds a table', () => {
  const paragraph = {
    section: 0,
    paragraph: 0,
    text: '\ufffc\ufffc',
    compositions: [{ unit: 1 }],
  };
  const table = { section: 0, paragraph: 0, anchorUnit: 0, node: 3 };
  assert.deepEqual(inlineTableHostAnchors(paragraph, [table]).textAnchorUnits, [1]);
  assert.equal(
    inlineTableHostAnchors({ ...paragraph, compositions: [] }, [table]).state,
    'unavailable',
  );
});

test('a page number ends where its area does, and where the writer put its spacing', () => {
  const page = {
    ordinal: 0,
    number: 1,
    paper: { x: 0, y: 0, width: 800, height: 1100 },
    header: { x: 100, y: 50, width: 600, height: 40 },
    footer: { x: 100, y: 1000, width: 600, height: 40 },
  };
  const measure = (text) => ({ width: text.length * 12, advance: 6, height: 12 });
  const place = (position, options, target = page) =>
    placePageNumberGlyph(target, position, '- 1 -', { text: '- 1 -' }, 0, measure, options).glyph;
  assert.deepEqual([place(5).y, place(5, { spaced: true }).y], [1028, 1040 - 12 * 1.6]);
  assert.equal(place(2).y, 50);
  assert.deepEqual([place(5).width, place(5).x], [30, 385]);
  assert.deepEqual(
    place(5).characters.map((item) => item.x),
    [0, 6, 12, 18, 24],
  );
  // An area without height still leaves the number on the paper.
  const flat = { ...page, footer: { ...page.footer, y: 1060, height: 0 } };
  assert.equal(place(5, {}, flat).y, 1060);
  assert.ok(
    compareVersions('5.1.1.0', '5.1.1.0') === 0 && compareVersions('5.1.0.1', '5.1.1.0') < 0,
  );
});

test('a syllable of old Hangul takes the room of one letter and shows its letters inside it', () => {
  const joined = '\u1112\u119e\u11ab';
  assert.deepEqual(oldHangulSyllable(joined), { joined, lead: 'ㅎ', vowel: 'ㆍ', tail: 'ㄴ' });
  assert.deepEqual(oldHangulSyllable('\uf53a'), oldHangulSyllable(joined));
  // Letters that make a syllable of today are left to the font.
  for (const text of ['한', '\u1112\u1161\u11ab', '\u1112', 'a'])
    assert.equal(oldHangulSyllable(text), null);
  const draw = (whole) => {
    const drawn = [];
    let at = [0, 0];
    const ctx = {
      save() {},
      restore() {},
      scale() {},
      translate: (x, y) => (at = [x, y]),
      measureText: (text) => ({
        width: text === joined ? whole : 10,
        actualBoundingBoxLeft: 0,
        actualBoundingBoxRight: 10,
        actualBoundingBoxAscent: 8,
        actualBoundingBoxDescent: 0,
      }),
      fillText: (text) => drawn.push([text, ...at]),
    };
    paintComposition(ctx, 100, 50, { em: 10, syllable: oldHangulSyllable(joined) });
    return drawn;
  };
  assert.deepEqual(
    draw(26).map(([text]) => text),
    ['ㅎ', 'ㆍ', 'ㄴ'],
  );
  assert.ok(draw(26).every(([, x, y]) => x >= 100 && x < 110 && y >= 50 && y < 60));
  // A font that joins the letters draws them itself.
  assert.deepEqual(draw(10), [[joined, 0, 0]]);
});

test('signs that only the fonts of Hancom Office have show as the character that looks the same', () => {
  const text = '\u{f0854}\u{f02fc}\u{f03ef}\u{f00c1}';
  const paragraph = {
    section: 0,
    paragraph: 0,
    text,
    characterRanges: [{ start: 0, end: text.length, charShapeId: 1 }],
  };
  const style = createTextStyle(
    { format: 'hwpx', paragraphs: [paragraph], characterShapes: [{ id: 1, height: 1000 }] },
    '20px sans-serif',
  );
  const at = (unit) => style.displayGlyph(paragraph, unit, 'text', text.slice(unit, unit + 2));
  assert.deepEqual(
    [0, 2, 4].map((unit) => at(unit).text),
    ['『', '►', '한'],
  );
  assert.deepEqual(at(6).composed.letters, ['끝']);
});
