import assert from 'node:assert/strict';
import test from 'node:test';
import {
  controlInsertCaret,
  getControlInsertAvailability,
  type InsertControlPayload,
} from '../packages/core/src/commands/control-insert.ts';

const size = { width: 1000, height: 500 };
const payload = (target: object, options: object) =>
  ({ target, selectionVersion: 1, options }) as unknown as InsertControlPayload;

test('typing goes on after a drawing in the text line', () => {
  const inline = { kind: 'rectangle', box: { ...size, inLine: true } };
  const hwpx = (address: object) => ({ coordinateSpace: 'inline-object', address });
  assert.deepEqual(
    controlInsertCaret(payload(hwpx({ section: 1, paragraph: 5, unit: 3 }), inline)),
    { section: 1, paragraph: 4, startUnit: 4 },
  );
  const hwp5 = { coordinateSpace: 'display', section: 0, paragraph: 2, startUnit: 7, endUnit: 7 };
  assert.deepEqual(controlInsertCaret(payload(hwp5, inline)), {
    section: 0,
    paragraph: 2,
    startUnit: 8,
  });
  // A drawing over the text leaves the selection to the page, and a cell made here has no row.
  assert.equal(controlInsertCaret(payload(hwp5, { kind: 'line', box: size })), undefined);
  assert.equal(controlInsertCaret(payload(hwp5, { kind: 'header', area: size })), undefined);
  assert.equal(controlInsertCaret(payload(hwpx({ section: 0, unit: 0 }), inline)), undefined);
});

test('a document tells why nothing can be inserted', () => {
  const state = (content: object, more: object = {}) =>
    ({
      status: 'ready',
      content: { format: 'hwp5', controlInsertionAvailable: true, ...content },
      nativeHistoryStats: { protocolVersion: 2 },
      nativeHistoryRevision: 0,
      ...more,
    }) as unknown as Parameters<typeof getControlInsertAvailability>[0];
  assert.deepEqual(getControlInsertAvailability(state({})), { enabled: true });
  const reason = (value: Parameters<typeof getControlInsertAvailability>[0]) =>
    getControlInsertAvailability(value).reason;
  assert.equal(reason(state({ controlInsertionAvailable: false })), 'ControlInsertionUnavailable');
  assert.equal(reason(state({ format: 'hwpx' })), 'ControlInsertionUnavailable');
  assert.equal(reason(state({ readOnly: true })), 'ReadOnlyDocument');
  assert.equal(reason(state({ limited: true })), 'ControlInsertRequiresFullDocument');
  assert.equal(reason(state({}, { status: 'busy' })), 'EditorNotReady');
  assert.equal(
    reason(state({}, { nativeHistoryStats: { protocolVersion: 1 } })),
    'HistoryV2Required',
  );
});
