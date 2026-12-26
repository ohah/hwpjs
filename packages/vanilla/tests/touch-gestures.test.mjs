import assert from 'node:assert/strict';
import test from 'node:test';
import { createTouchGestures } from '../src/touch-gestures.ts';

class Node {
  handlers = [];
  style = {};
  dataset = {};
  hidden = false;
  scrollTop = 0;
  scrollLeft = 0;
  setAttribute() {}
  append() {}
  remove() {}
  setPointerCapture() {}
  addEventListener(type, handler) {
    this.handlers.push([type, handler]);
  }
  send(type, values = {}) {
    const event = { type, isTrusted: true, isPrimary: true, pointerType: 'touch', pointerId: 7 };
    let stopped = false;
    Object.assign(event, { timeStamp: Date.now(), target: this, cancelable: true }, values);
    event.preventDefault = () => (event.defaultPrevented = true);
    event.stopImmediatePropagation = () => (stopped = true);
    for (const [name, handler] of this.handlers) if (name === type && !stopped) handler(event);
    return { prevented: event.defaultPrevented === true, stopped };
  }
  contains = () => false;
  getBoundingClientRect = () => ({ left: 0, top: 0, right: 500, bottom: 500 });
}
class Made {
  constructor(type, values) {
    Object.assign(this, values, { type });
  }
}
function page(t, values = {}) {
  t.mock.timers.enable({ apis: ['setTimeout', 'setInterval', 'Date'] });
  const heard = [],
    made = [];
  const canvas = new Node(),
    viewport = new Node(),
    window = Object.assign(new Node(), { PointerEvent: Made, MouseEvent: Made });
  canvas.ownerDocument = { createElement: () => (made.push(new Node()), made.at(-1)) };
  canvas.dispatchEvent = (event) =>
    heard.push(`${event.type.replace('pointer', '')} ${event.clientX},${event.clientY}`);
  const state = { ends: null, held: false, object: false };
  const gestures = createTouchGestures({
    canvas,
    viewport,
    container: new Node(),
    window,
    scale: () => 1,
    holds: () => state.held,
    overObject: () => state.object,
    overSelection: () => false,
    settled: () => true,
    selectionEnds: () => state.ends,
    takeEnd: (last) => heard.push(`take ${last}`),
    extend: ({ clientX, clientY }) => heard.push(`to ${clientX},${clientY}`),
    ...values,
  });
  const at = (x, y) => ({ clientX: x, clientY: y, target: canvas });
  return {
    heard,
    state,
    gestures,
    viewport,
    down: (x, y, more) => viewport.send('pointerdown', { ...at(x, y), ...more }),
    move: (x, y) => window.send('pointermove', at(x, y)),
    up: (x, y) => window.send('pointerup', at(x, y)),
    handles: () => made.filter((node) => node.dataset.role?.startsWith('selection-')),
  };
}

test('손가락을 밀면 글을 누르지 않고, 떼면 눌렀던 자리를 누른다', (t) => {
  const { heard, down, move, up } = page(t);
  assert.deepEqual(down(10, 20), { prevented: true, stopped: true });
  move(10, 60);
  up(10, 90);
  assert.deepEqual(heard, []);
  down(10, 20);
  up(12, 21);
  // 손가락은 같은 자리를 두 번 누르지 못하므로 처음 자리로 맞춘다.
  t.mock.timers.tick(200);
  down(18, 25);
  up(18, 25);
  assert.deepEqual(heard, ['down 10,20', 'up 10,20', 'down 10,20', 'up 10,20']);
});

test('길게 누르면 낱말을 고르고 떼면 메뉴가 열리며, 그대로 끌면 선택이 늘어난다', (t) => {
  const { heard, down, move, up, viewport } = page(t);
  down(10, 20);
  assert.equal(viewport.send('touchmove').prevented, false);
  t.mock.timers.tick(500);
  assert.equal(viewport.send('touchmove').prevented, true);
  up(10, 20);
  const word = ['down 10,20', 'up 10,20', 'down 10,20', 'up 10,20'];
  assert.deepEqual(heard.splice(0), [...word, 'contextmenu 10,20']);
  down(10, 20);
  t.mock.timers.tick(500);
  move(90, 60);
  up(90, 60);
  assert.deepEqual(heard, [...word, 'to 90,60']);
});

test('고른 개체를 누른 손가락은 쪽을 밀지 않고, 다른 개체는 쪽을 민다', (t) => {
  const { state, down, up, viewport, heard } = page(t);
  state.held = true;
  assert.equal(down(10, 20).stopped, false);
  assert.equal(viewport.send('touchmove').prevented, true);
  up(10, 20);
  state.held = false;
  state.object = true;
  assert.equal(down(10, 20).stopped, false);
  assert.equal(viewport.send('touchmove').prevented, false);
  up(10, 20);
  assert.deepEqual(heard, []);
});

test('선택의 끝에 손잡이를 두고, 끌면 반대쪽 끝은 그대로 둔다. 마우스에는 보이지 않는다', (t) => {
  const { state, down, up, handles, heard, gestures } = page(t);
  state.ends = { from: { x: 50, y: 100, height: 20 }, to: { x: 90, y: 100, height: 20 } };
  down(60, 110, { pointerType: 'mouse' });
  gestures.paint();
  assert.deepEqual(
    handles().map((handle) => handle.hidden),
    [true, true],
  );
  down(60, 110);
  up(60, 110);
  heard.length = 0;
  const [, last] = handles();
  assert.deepEqual([last.hidden, last.style.left, last.style.top], [false, '90px', '120px']);
  // 손가락은 줄보다 아래에 있다.
  last.send('pointerdown', { clientX: 95, clientY: 130 });
  last.send('pointermove', { clientX: 195, clientY: 130 });
  assert.deepEqual(heard, ['take true', 'to 195,110']);
});
