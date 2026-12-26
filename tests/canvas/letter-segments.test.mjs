import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createLetterSegmenter,
  createNativeGraphemeSegmenter,
  segmentTexts,
  withTextBoundaries,
} from '../../web/preview/text-boundary-platform.mjs';
import {
  graphemeBounds,
  graphemeUnits,
  joinedSyllableStart,
} from '../../web/preview/text-input.mjs';

test('a text of plain letters is cut as the browser cuts it', () => {
  const native = createNativeGraphemeSegmenter(),
    letters = createLetterSegmenter();
  for (const text of [
    '',
    '가나 다, 2026. (12) “인용” ①②③\t끝\n',
    '\ufffc글상자\ufffc ㅇ□○ → ※ 漢字 カナ',
    '\u2007고정폭\u00a0묶음',
    // These have clusters, so the browser cuts them.
    '각\u1100\u1161\u11a8',
    'e\u0301 가\u0301',
    '줄\r\n바꿈',
    '👨‍👩‍👧 한😀글 ✌\ufe0f',
    '🇰🇷',
    '\u{f02b1}\u{f012b}',
  ]) {
    const expected = [...native.segment(text)].map(({ segment, index }) => [segment, index]);
    const found = letters.segment(text);
    assert.deepEqual(
      [...found].map(({ segment, index }) => [segment, index]),
      expected,
      text,
    );
    assert.deepEqual(
      [...segmentTexts(letters.segment(text))],
      expected.map(([value]) => value),
    );
    for (const [, start] of expected)
      assert.deepEqual(
        [...(found.from?.(start) ?? found)].filter(({ index }) => index >= start).length,
        expected.filter(([, index]) => index >= start).length,
      );
    for (let unit = -1; unit <= text.length; unit++)
      assert.equal(found.containing(unit)?.index, native.segment(text).containing(unit)?.index);
    const units = graphemeUnits(text),
      bounds = graphemeBounds(text);
    for (let unit = -1; unit <= text.length + 1; unit++)
      assert.equal(bounds.has(unit), units.includes(unit), `${text} ${unit}`);
    assert.equal(bounds.has(0.5), false);
  }
});

test('a host with boundaries of its own is asked for each text', () => {
  const asked = [];
  withTextBoundaries(
    { segments: (text) => (asked.push(text), [{ segment: text, index: 0 }]), word: () => [] },
    () => assert.deepEqual(segmentTexts(createLetterSegmenter().segment('가나')), ['가나']),
  );
  assert.deepEqual(asked, ['가나']);
});

test('Backspace takes a syllable of joining letters as a whole', () => {
  const text = '가ᄒᆞᆫ글ᄫᆞᆯ되';
  assert.deepEqual(
    [9, 8, 5, 4, 1].map((unit) => joinedSyllableStart(text, unit)),
    [9, 5, 5, 1, 1],
  );
  // A tail behind a syllable of today, and first letters without a vowel.
  assert.equal(joinedSyllableStart('나가\u11ab', 3), 1);
  assert.equal(joinedSyllableStart('나\u112b', 2), 1);
});
