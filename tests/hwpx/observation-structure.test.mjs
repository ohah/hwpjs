import test from 'node:test';
import assert from 'node:assert/strict';
import { isObjectList } from '../../web/preview/observation-structure.mjs';
import { characterRangeValues } from '../../web/preview/character-range-values.mjs';
import { characterRangesState } from '../../web/preview/character-property-selection.mjs';

test('a frozen paragraph list is checked once and a mutable one every time', () => {
  let reads = 0;
  const rows = new Proxy([{}, {}, {}], {
    get(target, key) {
      if (typeof key === 'string' && /^\d+$/.test(key)) reads++;
      return Reflect.get(target, key);
    },
  });
  assert.equal(isObjectList(rows), true);
  assert.equal(isObjectList(rows), true);
  assert.equal(reads, 6);
  Object.freeze(rows);
  assert.equal(isObjectList(rows), true);
  assert.equal(isObjectList(rows), true);
  assert.equal(reads, 9);
  for (const value of [null, {}, [null], [1], Object.freeze([{}, undefined])])
    assert.equal(isObjectList(value), false);
  const mutable = [{}];
  assert.equal(isObjectList(mutable), true);
  mutable.push(null);
  assert.equal(isObjectList(mutable), false);
});

test('formatting of a whole document reads each paragraph a bounded number of times', () => {
  let reads = 0;
  const count = 400;
  const paragraphs = Array.from({ length: count }, (_, paragraph) => ({
    section: 0,
    get paragraph() {
      reads++;
      return paragraph;
    },
    text: 'ab',
    characterRanges: [{ start: 0, end: 2, charShapeId: 1 }],
  }));
  const content = {
    paragraphs,
    characterPropertiesAvailable: true,
    characterShapes: [{ id: 1, bold: true }],
  };
  const ranges = paragraphs.map((_, paragraph) => ({
    section: 0,
    paragraph,
    startUnit: 0,
    endUnit: 2,
  }));
  assert.equal(characterRangeValues(content, ranges, () => 7).length, count);
  characterRangesState(content, ranges, 'bold');
  assert.ok(reads < count * 12, String(reads));
});
