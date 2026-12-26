import assert from 'node:assert/strict';
import test from 'node:test';
import { zoomWithFingers } from '../src/pinch-zoom.ts';

test('두 손가락 사이가 멀어진 만큼 가까운 배율로 가고, 손가락 사이의 자리는 그대로다', () => {
  const root = new EventTarget();
  const viewport = {
    scrollLeft: 0,
    scrollTop: 100,
    getBoundingClientRect: () => ({ left: 0, top: 50 }),
  };
  root.querySelector = () => ({ firstElementChild: viewport });
  let percent = 100;
  zoomWithFingers(root, {
    levels: [50, 75, 100, 125, 150, 200, 300],
    current: () => percent,
    zoom: (next) => ((percent = next), true),
    signal: new AbortController().signal,
  });
  const send = (type, values) => {
    const event = Object.assign(new Event(type, { cancelable: true }), values);
    root.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const fingers = (gap) => ({
    touches: [
      { clientX: 200 - gap / 2, clientY: 250 },
      { clientX: 200 + gap / 2, clientY: 250 },
    ],
  });
  assert.equal(send('touchmove', { touches: [{ clientX: 0, clientY: 0 }] }), false);
  send('touchstart', fingers(100));
  assert.equal(send('touchmove', fingers(210)), true);
  assert.deepEqual([percent, viewport.scrollLeft, viewport.scrollTop], [200, 200, 400]);
  send('touchend', { touches: [] });
  const wheel = { ctrlKey: true, clientX: 0, clientY: 50, deltaMode: 0 };
  assert.equal(send('wheel', { ...wheel, ctrlKey: false, deltaY: 100 }), false);
  send('wheel', { ...wheel, deltaY: 20 });
  assert.equal(percent, 200);
  send('wheel', { ...wheel, deltaY: 20 });
  assert.equal(percent, 150);
});
