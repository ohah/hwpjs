import assert from 'node:assert/strict';
import test from 'node:test';
import { createInlineObjectMove } from '../src/inline-object-move.ts';

const target = () => {
  const events = new EventTarget();
  events.fire = (type, patch) => {
    const event = new Event(type, { cancelable: true });
    for (const [key, value] of Object.entries({ pointerId: 1, buttons: 0, ...patch }))
      Object.defineProperty(event, key, { value });
    Object.defineProperty(event, 'isTrusted', { value: true });
    return events.dispatchEvent(event);
  };
  return events;
};

test('a new press gives up a drag that still waits for its object', async () => {
  const window = target(),
    canvas = target(),
    moved = [];
  let selected = null;
  Object.assign(canvas, {
    style: {},
    ownerDocument: {
      createElement: () => ({ dataset: {}, style: {}, setAttribute() {}, remove() {} }),
    },
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    hasPointerCapture: () => false,
    setPointerCapture() {},
  });
  const move = createInlineObjectMove({
    canvas,
    window,
    viewport: { scrollTop: 0, scrollLeft: 0, getBoundingClientRect: () => ({ top: 0 }) },
    container: { append() {}, getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    scale: () => 1,
    selected: () => selected,
    selectedBox: () => ({ x: 0, y: 0, width: 50, height: 50 }),
    dropPlace: () => ({ section: 0, paragraph: 2, unit: 3, caret: { x: 0, y: 0, height: 9 } }),
    take() {},
    move: (...places) => moved.push(places),
  });
  const press = { pointerId: 1, clientX: 5, clientY: 5 };
  // Another control moved this object, so nothing here is selected and the drag goes on waiting.
  move.begin(press, press);
  window.fire('pointerup', press);
  window.fire('pointerdown', press);
  selected = { section: 0, paragraph: 0, unit: 0 };
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual(moved, []);
  move.begin(press, press);
  window.fire('pointerup', press);
  assert.equal(moved.length, 1);
  move.close();
});
