import assert from 'node:assert/strict';
import test from 'node:test';
import { rulerTabs } from '../../../packages/vanilla/src/paragraph-ruler.ts';
import { nextKind, tabPosition, withTab, withoutTab } from '../src/tab-ruler-model.ts';

const definition = (items) => ({ id: 4, auto_left: '0', auto_right: '1', items });
const item = (pos, more) => ({ pos, kind: 'LEFT', leader: 'NONE', unit: 'HWPUNIT', ...more });

test('문단의 탭을 왼쪽부터 읽고, 돌려줄 수 없는 탭 정의는 눈금자에 두지 않는다', () => {
  const read = (items, tabDefinitionId = 4) =>
    rulerTabs({ tabDefinition: definition(items), tabDefinitionId });
  // 단위가 없는 옛 탭은 두 배로 적힌다.
  const tabs = read([
    item('9000', { kind: 'RIGHT', leader: 'DASH' }),
    item('8000', { unit: null }),
  ]);
  assert.deepEqual(tabs, {
    stops: [
      { position: 4000, align: 'left', leader: 'none' },
      { position: 9000, align: 'right', leader: 'dash' },
    ],
    autoLeft: false,
    autoRight: true,
  });
  assert.equal(read([item('9000', { leader: 'WAVE' })]), null);
  assert.equal(read([], 5), null);
  assert.equal(rulerTabs({}), null);
});

test('탭은 눈금에 맞춰 놓이고, 같은 자리에는 하나만 남는다', () => {
  assert.equal(tabPosition(0, 400), null);
  assert.equal(tabPosition(401, 400), null);
  const position = tabPosition(94, 400);
  assert.ok(Math.abs(position - 7087) <= 1, String(position));
  const a = { position: 1000, align: 'left', leader: 'none' },
    b = { ...a, position: 3000 };
  const moved = { ...a, position: 3000, align: 'right' };
  assert.deepEqual(withTab([a, b], { ...a, position: 2000 }), [a, { ...a, position: 2000 }, b]);
  // 눈금자는 상태가 바뀔 때마다 탭을 새로 읽는다.
  assert.deepEqual(withTab([a, b], moved, { ...a }), [moved]);
  assert.deepEqual(withoutTab([a, b], { ...a }), [b]);
  assert.equal(nextKind('decimal'), 'left');
});
