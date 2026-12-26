import assert from 'node:assert/strict';
import test from 'node:test';
import { nextMenuPlace } from '../apps/demo/src/menu-keyboard.ts';

test('방향키로 메뉴 제목과 항목 사이를 옮겨 다닌다', () => {
  const items = (menu) => [3, 0, 2][menu];
  const go = (key, menu, item) => nextMenuPlace(key, { menu, item }, 3, items);
  assert.deepEqual(go('ArrowRight', 2, null), { menu: 0, item: null });
  assert.deepEqual(go('ArrowLeft', 0, 1), { menu: 2, item: 0 });
  assert.deepEqual(go('ArrowDown', 0, null), { menu: 0, item: 0 });
  assert.deepEqual(go('ArrowUp', 0, null), { menu: 0, item: 2 });
  assert.deepEqual(go('ArrowDown', 0, 2), { menu: 0, item: 0 });
  assert.deepEqual(go('ArrowUp', 0, 0), { menu: 0, item: 2 });
  assert.deepEqual(go('End', 2, 0), { menu: 2, item: 1 });
  assert.deepEqual(go('Home', 2, null), { menu: 0, item: null });
  assert.equal(go('ArrowDown', 1, null), null);
  assert.equal(go('Enter', 0, 0), null);
});
