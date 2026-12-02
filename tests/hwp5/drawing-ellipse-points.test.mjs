import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeHwp5DrawingEllipsePoints } from '../../js/hwp5-drawing-ellipse-points.mjs';

const row = {
  owner_node: 15,
  component_node: 16,
  ellipse_node: 17,
  raw_points: [
    [3000, 2000],
    [5000, 2000],
    [3000, 3000],
  ],
  points: [
    [3000.25, 2000],
    [5000, 2000.5],
    [2999.75, 3000],
  ],
};
const decode = (rows) =>
  decodeHwp5DrawingEllipsePoints(new TextEncoder().encode(JSON.stringify(rows)));

test('preserves the native affine points independently of the raw ellipse coordinates', () => {
  assert.deepEqual(decode([row]), [row]);
  assert.deepEqual(decode([]), []);
  const sibling = { ...row, component_node: 18, ellipse_node: 19 };
  assert.deepEqual(decode([row, sibling]), [row, sibling]);
});

test('refuses ambiguous records and malformed ellipse point tuples', () => {
  for (const rows of [
    [row, row],
    [row, { ...row, owner_node: 17, component_node: 18, ellipse_node: 19 }],
    [{ ...row, owner_node: 17, component_node: 18, ellipse_node: 19 }, row],
    [row, { ...row, component_node: 17, ellipse_node: 18 }],
    [{ ...row, owner_node: 16 }],
    [{ ...row, schemaVersion: 1 }],
    [{ ...row, raw_points: row.points }],
    [
      {
        ...row,
        raw_points: [
          [2147483648, 0],
          [0, 0],
          [0, 0],
        ],
      },
    ],
    [
      {
        ...row,
        points: [
          [1, 2],
          [3, 4],
        ],
      },
    ],
    [
      {
        ...row,
        points: [
          [Infinity, 2],
          [3, 4],
          [5, 6],
        ],
      },
    ],
  ]) {
    assert.throws(() => decode(rows), /InvalidHwp5DrawingEllipsePoints/);
  }
});
