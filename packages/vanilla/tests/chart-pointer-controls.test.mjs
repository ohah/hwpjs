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

async function setup({ size = true, position = true } = {}) {
  const canvas = new PointerTarget(),
    window = new PointerTarget();
  const pointers = new Set();
  canvas.getBoundingClientRect = () => ({ left: 10, top: 20 });
  canvas.setPointerCapture = (id) => pointers.add(id);
  canvas.hasPointerCapture = (id) => pointers.has(id);
  canvas.releasePointerCapture = (id) => pointers.delete(id);
  const observation = { frame, editable: { size, position } };
  const target = {};
  let scale = 2;
  let scope = { state: { token: {} }, selection: {}, selector: {} };
  const commands = [],
    tasks = [];
  const controls = createChartResizeControls({
    canvas,
    viewport: { scrollLeft: 30, scrollTop: 40 },
    window,
    editor: {
      getObjectGeometry: async () => ({ state: 'available', observation, target }),
      dispatchCommand: async (command, payload) => commands.push([command, payload]),
    },
    scale: () => scale,
    repaint() {},
    track: (task) => tasks.push(task),
    scope: () => scope,
  });
  controls.paint(rectangle);
  await new Promise((resolve) => setTimeout(resolve, 0));
  controls.paint(rectangle);
  return {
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
        patch,
      );
    },
  };
}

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
