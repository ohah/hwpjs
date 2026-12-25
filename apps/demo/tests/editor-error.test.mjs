import assert from 'node:assert/strict';
import test from 'node:test';
import { isFailedOperation } from '../src/editor-error.ts';

test('only a read refused as unsupported, read-only or missing is not a failed document operation', () => {
  const refused = Error('UnsupportedChartRightAxisBounds');
  assert.equal(isFailedOperation({ error: refused, applied: false, read: true }), false);
  assert.equal(isFailedOperation({ error: refused, applied: false }), true);
  const locked = Error('AnchoredPictureReadOnly');
  assert.equal(isFailedOperation({ error: locked, applied: false, read: true }), false);
  // An empty signature frame: its picture is asked for again after every edit.
  const empty = Error('MissingPictureImage');
  assert.equal(isFailedOperation({ error: empty, applied: false, read: true }), false);
  assert.equal(isFailedOperation({ error: empty, applied: false }), true);
  const linked = Error('ExternalPictureImage');
  assert.equal(isFailedOperation({ error: linked, applied: false, read: true }), false);
  assert.equal(
    isFailedOperation({ error: Error('HistoryMutationUncertain'), applied: false, read: true }),
    true,
  );
  assert.equal(isFailedOperation({ error: 'Unsupported', applied: false, read: true }), true);
});
