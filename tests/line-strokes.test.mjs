import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL_BORDER_STYLES } from '../js/cell-border-command.mjs';
import { BORDER_LINE_STYLES, HWP5_BORDER_LINES } from '../js/border-fill-values.mjs';
import { lineDash, lineStrokeParts } from '../web/preview/line-strokes.mjs';
import { strikeStyle } from '../web/preview/strike-style.mjs';

test('every line that can be chosen for a cell can be drawn, and no other', () => {
  for (const line of BORDER_LINE_STYLES) {
    const drawn = lineStrokeParts(line, 1);
    assert.equal(drawn !== null, CELL_BORDER_STYLES.includes(line) && line !== 'NONE', line);
  }
  assert.deepEqual([...HWP5_BORDER_LINES].sort(), [...BORDER_LINE_STYLES].sort());
});

test('dashes grow with the width and match the measured output of Hangul', () => {
  const pt = 72 / 25.4;
  const near = (actual, expected) =>
    actual.forEach((value, index) => assert.ok(Math.abs(value - expected[index]) < 0.05, value));
  // Dotted 0.12 mm and dashed 0.2 mm lines of two PDF files.
  near(lineDash('DOT', 0.12 * pt), [0.48, 0.72]);
  near(lineDash('DASH', 0.2 * pt), [4.077, 2.518]);
  assert.deepEqual(lineDash('SOLID', 3), []);
  assert.equal(lineDash('DOUBLE_SLIM', 3), null);
});

test('the lines of a compound stroke stay inside its width', () => {
  for (const [line, count] of [
    ['DOUBLE_SLIM', 2],
    ['SLIM_THICK', 2],
    ['THICK_SLIM', 2],
    ['SLIM_THICK_SLIM', 3],
  ]) {
    const parts = lineStrokeParts(line, 10);
    assert.equal(parts.length, count);
    for (const { offset, width } of parts) assert.ok(Math.abs(offset) + width / 2 <= 5.0001, line);
  }
});

test('a line without a width or a known name is not drawn', () => {
  for (const width of [0, -1, NaN, undefined]) assert.equal(lineStrokeParts('SOLID', width), null);
  for (const line of ['NONE', 'WAVE', 'constructor', undefined])
    assert.equal(lineStrokeParts(line, 1), null);
});

test('HWP5 취소선 모양 7은 HWPX의 가는 이중선과 같은 두 줄로 그린다', () => {
  const row = { raw_style: 7, raw_color: 0x00332211 };
  const xml = { raw_style: null, shape: 'DOUBLE_SLIM', color: '#112233' };
  const style = strikeStyle(true, row);
  assert.deepEqual(style, { kind: 'center', shape: 'DOUBLE_SLIM', color: '#112233' });
  assert.deepEqual(style, strikeStyle(true, xml));
  assert.equal(lineStrokeParts(style.shape, 2).length, 2);
  for (const enabled of [false, null, undefined]) assert.equal(strikeStyle(enabled, row), null);
  assert.equal(strikeStyle(true, { ...row, raw_color: 0xffffffff }), null);
  for (const raw_style of [13, 14, 15])
    assert.equal(strikeStyle(true, { ...row, raw_style }), null);
});

test('HWP5 취소선은 테두리 번호를 더하지 않고 글자 모양의 선 번호를 쓴다', () => {
  for (const [raw_style, shape] of [
    'SOLID',
    'DASH',
    'DOT',
    'DASH_DOT',
    'DASH_DOT_DOT',
    'LONG_DASH',
    'CIRCLE',
    'DOUBLE_SLIM',
    'SLIM_THICK',
    'THICK_SLIM',
    'SLIM_THICK_SLIM',
  ].entries()) {
    const style = strikeStyle(true, { raw_style, raw_color: 0 });
    assert.equal(style.shape, shape);
    assert.ok(lineStrokeParts(style.shape, 2), shape);
  }
});
