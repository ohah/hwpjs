import test from 'node:test';
import assert from 'node:assert/strict';
import { listenToDesk } from '../src/desk-pointer.ts';

class Press extends Event {
  clientX: number;
  offsetX: number;
  offsetY: number;
  constructor(type: string, init: any) {
    super(type, { cancelable: init.cancelable });
    this.clientX = init.clientX;
    this.offsetX = init.offsetX;
    this.offsetY = init.offsetY;
  }
}
/** A viewport around a stage around the canvas, with a handle that lies above the canvas. */
function fixture() {
  class Box extends EventTarget {
    clientWidth = 100;
    clientHeight = 100;
    inside: unknown[];
    constructor(...inside: unknown[]) {
      super();
      this.inside = inside;
    }
    contains(other: unknown) {
      return other === this || this.inside.includes(other);
    }
  }
  const canvas = new Box(),
    handle = new Box(),
    stage = new Box(canvas, handle),
    viewport = new Box(stage, canvas, handle),
    lifetime = new AbortController(),
    pressed: number[] = [];
  canvas.addEventListener('pointerdown', (event) => {
    pressed.push((event as Press).clientX);
    event.preventDefault();
  });
  listenToDesk(viewport as any, canvas as any, lifetime.signal);
  const press = (target: Box, offsetX = 5) => {
    const event = new Press('pointerdown', { cancelable: true, clientX: 42, offsetX, offsetY: 5 });
    Object.defineProperty(event, 'target', { value: target });
    viewport.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { canvas, handle, stage, viewport, lifetime, pressed, press };
}

test('a press beside the sheets reaches the canvas and keeps the focus it chose', () => {
  const f = fixture();
  assert.equal(f.press(f.viewport), true);
  assert.equal(f.press(f.stage), true);
  assert.deepEqual(f.pressed, [42, 42]);
});
test('the canvas, controls above it and the scrollbar are not pressed twice', () => {
  const f = fixture();
  assert.equal(f.press(f.canvas), false);
  assert.equal(f.press(f.handle), false);
  assert.equal(f.press(f.viewport, 100), false);
  assert.deepEqual(f.pressed, []);
});
test('a closed surface stops listening', () => {
  const f = fixture();
  f.lifetime.abort();
  assert.equal(f.press(f.viewport), false);
  assert.deepEqual(f.pressed, []);
});
