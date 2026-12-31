import assert from 'node:assert/strict';
import test from 'node:test';
import {
  absorbInlineSpaceBelowTables,
  withoutSpaceBelowTables,
} from '../../web/preview/below-host-floating-table-flow.mjs';
import { ownLineBelowTable, ownLineBelowTables } from '../../web/preview/own-line-below-table.mjs';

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

test('a table lower than the empty line leaves the rest of it, and the line follows several tables', () => {
  const plain = { table: table({ allow_overlap: false }), height: 10 },
    line = ownLineBelowTable(host, table(), measure).height;
  assert.equal(ownLineBelowTables(host, [plain], measure).height, line - 10);
  assert.equal(ownLineBelowTables(host, [{ ...plain, height: line }], measure), null);
  // 156741101_press_release_band.hwpx: three tables, and the text goes on one line below them.
  const three = { ...host, text: '\ufffc'.repeat(3) },
    high = { ...plain, height: 500 };
  assert.equal(ownLineBelowTables(three, [high, high, high], measure).height, line);
  assert.equal(ownLineBelowTables({ ...three, text: '\ufffc 가' }, [high, high], measure), null);
  const inline = { table: table({ geometry: { treat_as_character: true, vertical_offset: 0 } }) };
  assert.equal(ownLineBelowTables(host, [inline], measure), null);
});

test('떠 있는 표 아래 한 줄짜리 표는 문단 위 간격만 흡수하고 표 바깥 여백은 둔다', () => {
  const preceding = { table: { ...table(), section: 0, hostParagraph: 0 } };
  const next = {
    inline: true,
    splitMode: 'whole',
    table: {
      section: 0,
      hostParagraph: 3,
      anchorUnit: 0,
      sourceGeometry: { geometry: { treat_as_character: true } },
    },
    host: { ...host, paragraphShape: { before: 1000 } },
    outerInsets: { top: 641 / 75, bottom: 141 / 75 },
  };
  const top = (patch = {}, flow = {}, separator = []) => {
    const entry = { ...next, ...patch };
    absorbInlineSpaceBelowTables(
      [{ tableIndex: 0 }, ...separator, { tableIndex: 1 }],
      [preceding, entry],
      [{ paragraph: 3, ...flow }],
    );
    assert.equal(entry.outerInsets.bottom, 141 / 75);
    return entry.outerInsets.top;
  };
  assert.ok(Math.abs(top() - 141 / 75) < 1e-10);
  for (const flow of [{ page_break: true }, { column_break: true }])
    assert.equal(top({}, flow), 641 / 75);
  for (const patch of [
    { inlineFlow: {} },
    { captionReservation: {} },
    { host: { ...next.host, text: '앞\ufffc' } },
  ])
    assert.equal(top(patch), 641 / 75);
  assert.equal(top({}, {}, [{ kind: 'gap', ownLine: true }]), 641 / 75);
});
