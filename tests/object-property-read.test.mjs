import assert from 'node:assert/strict';
import test from 'node:test';
import { readObjectProperty } from '../web/preview/object-property-read.mjs';

const failing = (message) => () => {
  throw Error(message);
};

test('a layout the editor cannot change is reported as unavailable', () => {
  assert.deepEqual(
    readObjectProperty(() => 7),
    { value: 7, reason: null },
  );
  for (const reason of [
    'UnsupportedObjectBodyFlowCaption',
    'UnsupportedObjectBodyFlowPosition',
    'UnsupportedObjectOuterMargins',
    'UnsupportedRelativeObjectGeometry',
    'ObjectGeometryReadOnly',
  ])
    assert.deepEqual(readObjectProperty(failing(reason)), { value: null, reason });
});

test('stale targets, malformed replies and engine failures are still errors', () => {
  for (const reason of [
    'InvalidObjectGeometryTarget',
    'HistoryMutationUncertain',
    'InvalidObjectBodyFlowObservation',
    'OutOfMemory',
    'UnsupportedCompression',
  ])
    assert.throws(() => readObjectProperty(failing(reason)), { message: reason });
});
