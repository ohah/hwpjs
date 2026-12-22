import assert from 'node:assert/strict';
import test from 'node:test';
import { isFieldMark, pastFieldMarks } from '../../web/preview/field-marks.mjs';
import { displayRunText, layoutContent } from '../../web/preview/layout.mjs';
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
