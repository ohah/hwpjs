import assert from 'node:assert/strict';
import test from 'node:test';
import { isFailedOperation } from '../src/editor-error.ts';

test('only a read refused as unsupported is not a failed document operation', () => {
  const refused = Error('UnsupportedChartRightAxisBounds');
  assert.equal(isFailedOperation({ error: refused, applied: false, read: true }), false);
  assert.equal(isFailedOperation({ error: refused, applied: false }), true);
  assert.equal(
    isFailedOperation({ error: Error('HistoryMutationUncertain'), applied: false, read: true }),
    true,
  );
  assert.equal(isFailedOperation({ error: 'Unsupported', applied: false, read: true }), true);
});
