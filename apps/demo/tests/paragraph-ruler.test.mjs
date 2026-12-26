import assert from 'node:assert/strict';
import test from 'node:test';
import { paragraphRuler } from '../../../packages/vanilla/src/paragraph-ruler.ts';
import { draggedMargins, handlePlaces } from '../src/paragraph-ruler-model.ts';

const boxes = { paper: { x: 20 }, column: { x: 120, width: 400 } };
const row = (more) => ({
  kind: 'text',
  section: 0,
  paragraph: 3,
  startUnit: 0,
  endUnit: 5,
  x: 200,
  width: 60,
  referenceBoxes: boxes,
  // 문서에는 두 배로 적힌다.
  paragraphShape: { left: 3000, right: 1500, indent: -3000 },
  ...more,
});
const at = { section: 0, paragraph: 3, startUnit: 2 };

test('본문은 단의 너비를, 셀은 줄과 여백으로 셀 안의 너비를 잰다', () => {
  const margins = { left: 1500, right: 750, indent: -1500 };
  assert.deepEqual(paragraphRuler([row()], at), { left: 100, width: 400, margins });
  assert.deepEqual(paragraphRuler([row({ tableNode: 7 })], at), { left: 180, width: 90, margins });
  // 내어 쓴 문단의 둘째 줄은 그만큼 좁다.
  const second = row({ tableNode: 7, startUnit: 1, width: 40 });
  assert.equal(paragraphRuler([second], at).width, 90);
  assert.equal(paragraphRuler([row({ vertical: 'all' })], at), null);
  assert.equal(paragraphRuler([row()], { section: 0 }), null);
});

test('표시를 끌면 그 표시가 뜻하는 여백만 바뀐다', () => {
  const value = { left: 0, width: 400, margins: { left: 1417, right: 0, indent: 1417 } };
  assert.deepEqual(handlePlaces(value), { first: 2834, rest: 1417, both: 1417, right: 30000 });
  const close = (actual, expected) => {
    assert.deepEqual(Object.keys(actual), Object.keys(expected));
    for (const [name, number] of Object.entries(expected))
      assert.ok(Math.abs(actual[name] - number) <= 2, name + ' ' + actual[name]);
  };
  close(draggedMargins('first', value, -2834), { left: 0, indent: -1417 });
  close(draggedMargins('rest', value, 1417), { left: 2834, indent: 0 });
  close(draggedMargins('both', value, 1417), { left: 2834, indent: 1417 });
  close(draggedMargins('both', value, -9999), { left: 0, indent: 1417 });
  close(draggedMargins('right', value, -1417), { right: 1417 });
  close(draggedMargins('right', value, 5000), { right: 0 });
  assert.ok(draggedMargins('rest', value, 99999).left <= 29000);
});
