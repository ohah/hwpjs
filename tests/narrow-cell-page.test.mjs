import assert from 'node:assert/strict';
import test from 'node:test';
import { sourceTableCellInsets } from '../web/preview/table-source-insets.mjs';

const table = {};
const cell = (width) => ({
  width,
  sourceMargin: { has_margin: true, header: false, margin: [510, 510, 141, 141] },
});

test('the margins of a cell leave room for its text', () => {
  const wide = sourceTableCellInsets(table, cell(5000));
  assert.equal(wide.left, 6.8);
  assert.equal(wide.right, 6.8);
  // Splitting a thin column makes cells narrower than their margins.
  const thin = sourceTableCellInsets(table, cell(282));
  assert(Math.abs(3.76 - thin.left - thin.right - 1) < 1e-9);
  assert.equal(thin.left, thin.right);
  assert.equal(thin.top, wide.top);
  assert.equal(thin.bottom, wide.bottom);
});
