import assert from 'node:assert/strict';
import test from 'node:test';
import { CELL_BORDER_STYLES } from '../js/cell-border-command.mjs';
import { BORDER_LINE_STYLES, HWP5_BORDER_LINES } from '../js/border-fill-values.mjs';
import { lineDash, lineStrokeParts } from '../web/preview/line-strokes.mjs';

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
