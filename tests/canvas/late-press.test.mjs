import assert from 'node:assert/strict';
import test from 'node:test';
import { createLatePress } from '../../web/preview/late-press.mjs';

const event = (clientX, clientY, more = {}) => ({
  clientX,
  clientY,
  button: 0,
  isPrimary: true,
  isTrusted: true,
  pointerId: 1,
  pointerType: 'mouse',
  ...more,
});
function press({ under = 'text' } = {}) {
  const state = { ready: false, under, time: 0 },
    placed = [],
    lost = [],
    waiting = [];
  const late = createLatePress({
    ready: () => state.ready,
    seen: () => state.under,
    place: ({ clientX, clientY }) => placed.push([clientX, clientY]),
    lost: () => lost.push(true),
    wait: (run) => waiting.push(run),
    now: () => state.time,
  });
  const pass = (time = 16) => {
    state.time += time;
    waiting.splice(0).forEach((run) => run());
  };
  return { late, state, placed, lost, pass };
}

test('a press is made once the new screen is there', () => {
  const { late, state, placed, pass } = press();
  late.hover(event(10, 20), 'text');
  assert.equal(late.press(event(11, 20)), true);
  pass();
  assert.deepEqual(placed, []);
  state.ready = true;
  pass();
  pass();
  assert.deepEqual(placed, [[11, 20]]);
});

test('a press is given up when something else has come under the pointer', () => {
  const { late, state, placed, lost, pass } = press();
  late.hover(event(10, 20), 'text');
  late.press(event(10, 20));
  Object.assign(state, { ready: true, under: 'another line' });
  pass();
  assert.deepEqual([placed.length, lost.length], [0, 1]);
});

test('typing, another press and a long wait end it, and a press with a key is not held', () => {
  const { late, state, placed, pass } = press();
  late.press(event(1, 1));
  late.cancel();
  state.ready = true;
  pass();
  state.ready = false;
  late.press(event(2, 2));
  late.press(event(3, 3));
  state.ready = true;
  pass();
  assert.deepEqual(placed, [[3, 3]]);
  state.ready = false;
  late.press(event(4, 4));
  pass(1600);
  state.ready = true;
  pass();
  assert.deepEqual(placed.length, 1);
  assert.equal(late.press(event(5, 5, { shiftKey: true })), false);
  assert.equal(late.press(event(5, 5, { button: 2 })), false);
});
