import assert from 'node:assert/strict';
import test from 'node:test';
import { SET_OBJECT_GEOMETRY_COMMAND } from '@hwpjs/core';
import { createChartResizeControls } from '../src/chart-resize-controls.ts';
import { chartMovePlacement } from '../../../web/preview/chart-resize-geometry.mjs';

const frame = {
  width: 7500,
  height: 3750,
  treatAsCharacter: false,
  horizontalOffset: 1500,
  verticalOffset: 750,
};
const rectangle = {
  x: 20,
  y: 30,
  width: 100,
  height: 50,
  movePlacement: chartMovePlacement({
    geometry: { ...frame, widthRelative: 4, heightRelative: 2 },
    position: { relations: [2, 3, 2, 0] },
  }),
};

// These are listener-level tests. Trusted browser events are covered separately.
class PointerTarget {
  listeners = new Map();

  addEventListener(type, listener, { signal } = {}) {
    const entries = this.listeners.get(type) ?? [];
    entries.push({ listener, signal });
    this.listeners.set(type, entries);
  }

  dispatchEvent(event) {
    for (const entry of this.listeners.get(event.type) ?? []) {
      if (!entry.signal?.aborted) entry.listener(event);
      if (event.stopped) break;
    }
  }
}

function pointer(target, type, x, y, patch = {}) {
  const event = {
    type,
    defaultPrevented: false,
    stopped: false,
    preventDefault() {
      this.defaultPrevented = true;
    },
    stopImmediatePropagation() {
      this.stopped = true;
    },
    isTrusted: true,
    isPrimary: true,
    pointerType: 'mouse',
    button: 0,
    pointerId: 1,
    clientX: x,
    clientY: y,
    ...patch,
  };
  target.dispatchEvent(event);
  return event;
}

async function setup({ size = true, position = true, hit, ready = true, placement } = {}) {
  const canvas = new PointerTarget(),
    window = new PointerTarget();
  canvas.style = {};
  const pointers = new Set(),
    repaints = [];
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20 });
  canvas.setPointerCapture = (id) => pointers.add(id);
  canvas.hasPointerCapture = (id) => pointers.has(id);
  canvas.releasePointerCapture = (id) => pointers.delete(id);
  const observation = { frame, editable: { size, position } };
  const target = {};
  let held;
  let scale = 2;
  let scope = { state: { token: {} }, selection: {}, selector: {}, hit };
  const commands = [],
    tasks = [];
  const controls = createChartResizeControls({
    canvas,
    viewport: { scrollLeft: 30, scrollTop: 40 },
    window,
    editor: {
      getObjectGeometry: async () => ({ state: 'available', observation, target }),
      dispatchCommand: async (command, payload) => {
        commands.push([command, payload]);
        await held;
      },
    },
    scale: () => scale,
    repaint: (dragging) => repaints.push(dragging),
    track: (task) => tasks.push(task),
    scope: () => scope,
  });
  if (ready) {
    controls.paint(rectangle, placement);
    await new Promise((resolve) => setTimeout(resolve, 0));
    controls.paint(rectangle, placement);
  }
  return {
    repaints,
    hold(promise) {
      held = promise;
    },
    canvas,
    window,
    controls,
    commands,
    tasks,
    target,
    pointers,
    scale: (next) => (scale = next),
    stale: () => (scope = { ...scope, selection: {} }),
    pointer(type, x, y, patch) {
      return pointer(
        type === 'pointerdown' || type === 'click' || type === 'dblclick' ? canvas : window,
        type,
        x * scale - 20,
        y * scale - 20,
        { target: canvas, buttons: type === 'pointermove' ? 1 : 0, ...patch },
      );
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test('selected body click and double-click keep browser defaults and submit no edit', async () => {
  const h = await setup();
  let followup = 0;
  h.canvas.addEventListener('dblclick', () => followup++);
  assert.equal(h.pointer('pointerdown', 60, 55).defaultPrevented, false);
  h.pointer('pointermove', 61, 55);
  assert.equal(h.pointer('pointerup', 61, 55).defaultPrevented, false);
  assert.equal(h.pointer('dblclick', 61, 55).defaultPrevented, false);
  assert.equal(followup, 1);
  assert.deepEqual(h.commands, []);
  assert.equal(h.pointers.size, 0);
  h.controls.close();
});

test('position-only chart moves with zoom, one offset transaction and no handles', async () => {
  const h = await setup({ size: false });
  assert.equal(h.controls.paint(rectangle).handles, false);
  h.pointer('pointerdown', 60, 55);
  h.pointer('pointermove', 70, 60);
  assert.deepEqual(h.controls.paint(rectangle).patch, {
    horizontalOffset: 2250,
    verticalOffset: 375,
  });
  assert.deepEqual(h.commands, []);
  h.pointer('pointerup', 70, 60, { isTrusted: false });
  assert.deepEqual(h.commands, []);
  h.pointer('pointerup', 70, 60);
  await Promise.all(h.tasks);
  assert.deepEqual(h.commands, [
    [
      SET_OBJECT_GEOMETRY_COMMAND,
      { target: h.target, patch: { horizontalOffset: 2250, verticalOffset: 375 } },
    ],
  ]);
  assert.equal(h.pointer('dblclick', 70, 60).defaultPrevented, true);
  assert.equal(h.pointers.size, 0);
  h.controls.close();
});

test('resize handles win over body movement when both capabilities are present', async () => {
  const h = await setup();
  h.pointer('pointerdown', 119, 55);
  h.pointer('pointermove', 129, 55);
  h.pointer('pointerup', 129, 55);
  await Promise.all(h.tasks);
  assert.deepEqual(h.commands, [
    [SET_OBJECT_GEOMETRY_COMMAND, { target: h.target, patch: { width: 8250 } }],
  ]);
  h.controls.close();
});

test('zoom, stale selection, cancellation and drag back to origin submit no move', async () => {
  for (const cancel of [
    (h) => h.scale(1),
    (h) => h.stale(),
    (h) => h.pointer('pointercancel', 70, 60),
    (h) => pointer(h.window, 'keydown', 0, 0, { key: 'Escape' }),
    () => {},
  ]) {
    const h = await setup();
    h.pointer('pointerdown', 60, 55);
    h.pointer('pointermove', 70, 60);
    cancel(h);
    h.pointer('pointerup', 60, 55);
    await Promise.all(h.tasks);
    assert.equal(h.pointers.size, 0);
    assert.deepEqual(h.commands, []);
    h.controls.close();
  }
});

test('mouse pointer names what a press would do on the selected object', async () => {
  const h = await setup();
  const over = (x, y, patch) => {
    h.canvas.style.cursor = 'text';
    const event = h.pointer('pointermove', x, y, { buttons: 0, ...patch });
    return [h.canvas.style.cursor, event.stopped];
  };
  assert.deepEqual(over(60, 55), ['move', true]);
  assert.deepEqual(over(20, 30), ['nwse-resize', true]);
  assert.deepEqual(over(120, 30), ['nesw-resize', true]);
  assert.deepEqual(over(70, 30), ['ns-resize', true]);
  assert.deepEqual(over(120, 55), ['ew-resize', true]);
  // Text selection in progress, another element and empty paper keep their own pointer.
  assert.deepEqual(over(60, 55, { buttons: 1 }), ['text', false]);
  assert.deepEqual(over(60, 55, { target: {} }), ['text', false]);
  assert.deepEqual(over(300, 300), ['text', false]);
  h.controls.close();
});

test('a shape is held only where a press selects it', async () => {
  const placement = rectangle.movePlacement;
  const h = await setup({ hit: (x) => x < 40, placement });
  h.canvas.style.cursor = 'text';
  h.pointer('pointermove', 60, 55, { buttons: 0 });
  assert.equal(h.canvas.style.cursor, 'text');
  h.pointer('pointerdown', 60, 55);
  h.pointer('pointermove', 70, 60);
  h.pointer('pointerup', 70, 60);
  assert.equal(h.tasks.length, 0);
  h.pointer('pointerdown', 30, 55);
  h.pointer('pointermove', 40, 60);
  h.pointer('pointerup', 40, 60);
  await Promise.all(h.tasks);
  assert.deepEqual(
    h.commands.map(([, { patch }]) => patch),
    [{ horizontalOffset: 2250, verticalOffset: 375 }],
  );
  // The outer half of the border line selects the shape too.
  h.pointer('pointerdown', 18, 55);
  h.pointer('pointermove', 28, 60);
  h.pointer('pointerup', 28, 60);
  await Promise.all(h.tasks);
  assert.equal(h.commands.length, 2);
  h.controls.close();
});

test('the object stays where it was dropped until the edit is painted', async () => {
  const h = await setup({ size: false });
  let finish;
  h.hold(new Promise((resolve) => (finish = resolve)));
  h.pointer('pointerdown', 60, 55);
  h.pointer('pointermove', 70, 60);
  assert.equal(h.repaints.at(-1), true);
  h.pointer('pointerup', 70, 60);
  await settle();
  assert.equal(h.commands.length, 1);
  assert.equal(h.repaints.at(-1), true);
  const patch = { horizontalOffset: 2250, verticalOffset: 375 };
  assert.deepEqual(h.controls.paint(rectangle).patch, patch);
  // A second drag waits for the first edit.
  h.pointer('pointerdown', 60, 55);
  h.pointer('pointermove', 90, 60);
  assert.deepEqual(h.controls.paint(rectangle).patch, patch);
  finish();
  await Promise.all(h.tasks);
  assert.equal(h.repaints.at(-1), false);
  assert.equal(h.controls.paint(rectangle).patch, undefined);
  h.controls.close();
});

test('the press that selects an object also moves it, even when released early', async () => {
  for (const early of [false, true]) {
    const h = await setup({ ready: false });
    const at = (x, y) => ({ pointerId: 1, clientX: x * 2 - 20, clientY: y * 2 - 20 });
    h.controls.begin(at(60, 55), at(63, 55));
    h.controls.invalidate();
    assert.equal(h.pointer('pointermove', 70, 60).stopped, true);
    if (early) h.pointer('pointerup', 70, 60);
    h.controls.paint(rectangle);
    await settle();
    h.controls.paint(rectangle);
    await settle();
    if (!early) {
      assert.deepEqual(h.commands, []);
      assert.equal(h.canvas.style.cursor, 'move');
      assert.deepEqual(h.controls.paint(rectangle).patch, {
        horizontalOffset: 2250,
        verticalOffset: 375,
      });
      h.pointer('pointerup', 70, 60);
    }
    await Promise.all(h.tasks);
    assert.deepEqual(
      h.commands.map(([, { patch }]) => patch),
      [{ horizontalOffset: 2250, verticalOffset: 375 }],
    );
    assert.equal(h.pointers.size, 0);
    h.controls.close();
  }
});

test('a waiting press is dropped by Escape, another press, or an object that cannot move', async () => {
  const at = (x, y) => ({ pointerId: 1, clientX: x * 2 - 20, clientY: y * 2 - 20 });
  for (const [options, cancel] of [
    [{}, (h) => pointer(h.window, 'keydown', 0, 0, { key: 'Escape' })],
    [{}, (h) => h.pointer('pointerdown', 300, 300)],
    [{ position: false }, () => {}],
    [{ size: false, position: false }, () => {}],
  ]) {
    const h = await setup({ ready: false, ...options });
    h.controls.begin(at(60, 55), at(70, 60));
    cancel(h);
    for (let i = 0; i < 2; i++) {
      h.controls.paint(rectangle);
      await settle();
    }
    h.pointer('pointerup', 70, 60);
    await Promise.all(h.tasks);
    assert.deepEqual(h.commands, []);
    assert.equal(h.pointers.size, 0);
    h.controls.close();
  }
});
