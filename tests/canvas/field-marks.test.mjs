import assert from 'node:assert/strict';
import test from 'node:test';
import {
  evenFieldMarks,
  isFieldMark,
  pastFieldMarks,
  unmarkedText,
} from '../../web/preview/field-marks.mjs';
import { displayRunText, layoutContent } from '../../web/preview/layout.mjs';
import { paragraphSlice } from '../../web/preview/paragraph-slice.mjs';
import { wordAround } from '../../web/preview/text-input.mjs';
import { retainedTextView } from '../../web/preview/text-offsets.mjs';

const text = (value, startUnit) => ({
  type: 'text',
  text: value,
  raw: new Uint8Array(value.length * 2),
  startUnit,
});
const control = (code, startUnit) => ({
  type: 'control',
  code,
  raw: new Uint8Array(code === 13 ? 2 : 16),
  startUnit,
});
/** 직접 입력한 겹화살괄호 사이에 링크 하나가 든 문단입니다. */
function linked() {
  const view = retainedTextView({
    declaredUnits: 25,
    tokens: [
      text('«가', 0),
      control(3, 2),
      text('링크', 10),
      control(4, 12),
      text('나»»,', 20),
      control(13, 24),
    ],
  });
  return {
    section: 0,
    paragraph: 0,
    text: view.text,
    sourceOffsets: view.offsets,
    paragraphShape: {},
  };
}

test('표 뒤 문단 조각의 누름틀은 원래 위치에서 폭 없이 양쪽 커서 자리를 남긴다', () => {
  const view = retainedTextView({
    declaredUnits: 45,
    tokens: [
      control(2, 0),
      control(2, 8),
      control(11, 16),
      control(3, 24),
      text('가«나»', 32),
      control(4, 36),
      control(13, 44),
    ],
  });
  const p = { ...linked(), text: view.text, sourceOffsets: view.offsets };
  const slice = paragraphSlice(p, 3, p.text.length, 3);
  assert.equal(slice.text, '«가«나»»');
  assert.equal(displayRunText('«', slice, 3, 'text'), '');
  assert.equal(displayRunText('»', slice, 8, 'text'), '');
  assert.equal(displayRunText('«', slice, 5, 'text'), '«');
  assert.equal(displayRunText('»', slice, 7, 'text'), '»');
  const { rows } = layoutContent({ paragraphs: [slice] }, 100, (value) => ({
    width: value.length * 10,
    height: 16,
  }));
  const row = rows.find((item) => item.kind === 'text');
  assert.deepEqual(
    row.boundaries.map(({ unit }) => unit),
    [3, 4, 5, 6, 7, 8, 9],
  );
  assert.deepEqual(
    row.boundaries.map(({ x }) => x),
    [0, 0, 10, 20, 30, 40, 40],
  );
});

test('field marks are told apart from typed guillemets by their source length', () => {
  const p = linked();
  assert.equal(p.text, '«가«링크»나»»,');
  assert.deepEqual(
    [...p.text].map((_, unit) => isFieldMark(p, unit)),
    [false, false, true, false, false, true, false, false, false, false],
  );
  assert.equal(isFieldMark({ text: '«링크»' }, 0), false);
  assert.equal(isFieldMark(undefined, 0), false);
});

test('field marks have no glyph and no width while their units stay selectable', () => {
  const p = linked();
  const shown = [...p.text].map((value, unit) => displayRunText(value, p, unit, 'text')).join('');
  assert.equal(shown, '«가링크나»»,');
  const { rows } = layoutContent({ paragraphs: [p] }, 1000, (value) => ({
    width: value.length * 10,
    height: 16,
  }));
  const row = rows.find((item) => item.kind === 'text');
  const x = (unit) => row.boundaries.find((item) => item.unit === unit).x;
  assert.equal(x(2), x(3));
  assert.equal(x(5), x(6));
  assert.equal(x(5) - x(3), 20);
  assert.equal(row.text, p.text);
});

test('a picked range holds both marks of a field or neither', () => {
  // «가[링크]나»», with the marks at 2 and 5.
  const p = linked();
  const even = (from, to, ways) => evenFieldMarks(p, from, to, ways);
  assert.deepEqual(even(2, 5), [3, 5]);
  assert.deepEqual(even(3, 6), [3, 5]);
  assert.deepEqual(even(3, 5), [3, 5]);
  assert.deepEqual(even(2, 6), [2, 6]);
  assert.deepEqual(even(0, 3), [0, 2]);
  assert.deepEqual(even(5, 8), [6, 8]);
  assert.deepEqual(even(0, 5), [0, 6]);
  assert.deepEqual(even(0, 10), [0, 10]);
  assert.deepEqual(even(2, 3), [2, 2], 'a mark alone is nothing to see');
  assert.deepEqual(even(4, 8), [4, 8], 'half of a field stays as picked');
  assert.deepEqual(even(4, 4), [4, 4]);
  assert.deepEqual(evenFieldMarks({ text: '«링크»' }, 0, 3), [0, 3], 'typed guillemets');
});

test('a range that a key extends never moves its focus back', () => {
  const p = linked();
  // Shift and the right arrow through the whole link, from before its first mark.
  let range = [2, 2];
  const seen = [];
  for (let press = 0; press < 5; press++) {
    range = evenFieldMarks(p, range[0], range[1] + 1, { end: 1 });
    seen.push(range.join('-'));
  }
  assert.deepEqual(seen, ['3-3', '3-4', '3-5', '2-6', '2-7']);
  // And back to the left with the same start.
  assert.deepEqual(evenFieldMarks(p, 2, 5, { end: 1 }), [3, 5]);
  // From the middle of the link the focus passes the mark as it is.
  assert.deepEqual(evenFieldMarks(p, 4, 6, { end: 1 }), [4, 6]);
  // An edge in another paragraph stays where it is.
  assert.deepEqual(evenFieldMarks(p, 0, 3, { start: null, end: 0 }), [0, 2]);
  assert.deepEqual(evenFieldMarks(p, 3, 10, { start: 0, end: null }), [2, 10]);
});

test('deleting next to a mark reaches the visible neighbour, also in an unsent draft', () => {
  const p = linked();
  assert.equal(pastFieldMarks(p, p.text, 3, true), 2);
  assert.equal(pastFieldMarks(p, p.text, 6, true), 5);
  assert.equal(pastFieldMarks(p, p.text, 5, false), 6);
  assert.equal(pastFieldMarks(p, p.text, 1, true), 1);
  assert.equal(pastFieldMarks(p, p.text, 4, true), 4);
  const draft = '«가새«링크»나»»,';
  assert.equal(pastFieldMarks(p, draft, 4, true), 3);
  assert.equal(pastFieldMarks(p, draft, 7, true), 6);
  assert.equal(pastFieldMarks(p, draft, 3, true), 3);
  assert.equal(
    pastFieldMarks(
      {
        text: '«',
        sourceOffsets: [
          { at: 0, source: 0 },
          { at: 1, source: 8 },
        ],
      },
      '«가',
      2,
      true,
    ),
    2,
  );
});

test('a word is found in the text without its marks', () => {
  // «가[링크]나»», with the marks at 2 and 5.
  const p = linked();
  const plain = unmarkedText(p);
  assert.equal(plain.text, '«가링크나»»,');
  // Both sides of a mark are one place in the text that is seen.
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(plain.at), [1, 2, 2, 3, 4, 4]);
  // 링크 begins behind its first mark and ends in front of the last one.
  assert.deepEqual([plain.from(2), plain.to(4)], [3, 5]);
  assert.deepEqual([plain.from(1), plain.to(5)], [1, 7]);
  assert.deepEqual([plain.from(plain.text.length), plain.to(0)], [p.text.length, 0]);
  assert.deepEqual(
    [0, 1, 4, 7, 10].map((unit) => wordAround(p, unit)),
    [null, [1, 7], [1, 7], [1, 7], null],
  );
  const typed = unmarkedText({ text: '가 «나»' });
  assert.deepEqual([typed.text, typed.at(3), typed.from(3), typed.to(4)], ['가 «나»', 3, 3, 4]);
});

test('HWP 제목 차례 표식은 원본 좌표만 남기고 글자와 폭을 만들지 않는다', async () => {
  const { displayContent } = await import('../../web/preview/content.mjs');
  const { withDraftText } = await import('../../web/preview/draft-content.mjs');
  const { sourceTextChange } = await import('../../web/preview/text-offsets.mjs');
  const p = {
    text: '제목',
    textPresent: true,
    declaredUnits: 27,
    parentNodeIndex: null,
    tokens: [control(8, 0), control(8, 8), text('제목', 16), control(11, 18), control(13, 26)],
  };
  const source = { version: [5, 1, 1, 0], sections: [{ index: 0, paragraphs: [p] }] };
  const [paragraph] = displayContent(source).paragraphs;
  const shown = (p) =>
    [...p.text].map((letter, i) => displayRunText(letter, p, i, 'text')).join('');
  assert.equal(shown(paragraph), '제목◇');
  assert.equal(paragraph.text, '\ufffc\ufffc제목\ufffc');
  const { rows } = layoutContent({ paragraphs: [paragraph] }, 1000, (value) => ({
    width: value.length * 10,
    height: 16,
  }));
  const row = rows.find((row) => row.kind === 'text');
  assert.deepEqual(
    row.boundaries.slice(0, 4).map(({ x }) => x),
    [0, 0, 0, 10],
  );
  assert.deepEqual(
    sourceTextChange({ startUnit: 2, endUnit: 4, text: '차례' }, paragraph.sourceOffsets),
    { startUnit: 16, endUnit: 18, text: '차례' },
  );
  assert.equal(shown(withDraftText(paragraph, '앞' + paragraph.text)), '앞제목◇');
  assert.equal(shown(displayContent(source, { maxUnits: 3 }).paragraphs[0]), '제');
  assert.equal(displayRunText('\ufffc', { text: '\ufffc' }, 0, 'text'), '◇');
});
