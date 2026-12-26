import assert from 'node:assert/strict';
import test from 'node:test';
import { goToMenus, nextMenuPlace } from '../apps/demo/src/menu-keyboard.ts';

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

test('F10으로 메뉴에 갔다가 Esc로 있던 자리에 돌아온다', () => {
  const seen = [];
  const place = (tagName) => ({ tagName, focus: () => seen.push(tagName) });
  const text = place('TEXTAREA'),
    title = place('SUMMARY');
  const nav = { contains: (node) => node === title, querySelector: () => title };
  const press = (key, target, more) => {
    const event = { key, target, preventDefault: () => (event.defaultPrevented = true), ...more };
    goToMenus(nav, event);
    return event.defaultPrevented === true;
  };
  assert.equal(press('F10', text, { shiftKey: true }), false);
  assert.equal(press('F10', text), true);
  assert.equal(press('F10', title), true);
  assert.equal(press('Escape', text), false);
  assert.equal(press('Escape', title), true);
  assert.deepEqual(seen, ['SUMMARY', 'SUMMARY', 'TEXTAREA']);
});
