import assert from 'node:assert/strict';
import test from 'node:test';
import { withoutSpaceBelowTables } from '../../web/preview/below-host-floating-table-flow.mjs';
import { ownLineBelowTable } from '../../web/preview/own-line-below-table.mjs';

const measure = () => ({ width: 0, height: 16 });
const host = { section: 0, paragraph: 3, text: '\ufffc' };
const table = (position = {}, vertical_offset = 0) => ({
  sourceGeometry: {
    geometry: { treat_as_character: false, vertical_offset },
    text_wrap: 1,
    flow_with_text: true,
    allow_overlap: true,
    vertical_relative: 2,
    ...position,
  },
});

test('a table that may overlap others sends the empty line of its paragraph below', () => {
  const line = ownLineBelowTable(host, table(), measure);
  assert.equal(line.paragraph, 3);
  assert.ok(line.height >= 16);
  for (const other of [
    table({ allow_overlap: false }),
    table({ flow_with_text: false }),
    table({}, 60),
  ])
    assert.equal(ownLineBelowTable(host, other, measure), null);
  assert.equal(ownLineBelowTable({ ...host, text: 'a\ufffc' }, table(), measure), null);
});

test('that line stays where the space below a table gives way', () => {
  const line = ownLineBelowTable(host, table(), measure),
    space = { kind: 'gap', height: 5 };
  assert.deepEqual(
    withoutSpaceBelowTables([{ tableIndex: 0 }, line, space], [{ table: table() }]),
    [{ tableIndex: 0 }, line, space],
  );
  assert.equal(withoutSpaceBelowTables([{ tableIndex: 0 }, space], [{ table: table() }]).length, 1);
});
