import test from 'node:test';
import assert from 'node:assert/strict';
import { measureBlockTableHost } from '../../web/preview/block-table-host-flow.mjs';
import { isZeroAdvanceTextAnchor } from '../../web/preview/row-geometry.mjs';
import { paginateBodyRows } from '../../web/preview/page-row-flow.mjs';
import { reserveTableVerticalFlow } from '../../web/preview/table-vertical-flow-reservation.mjs';
import {
  heldTableAnchorAdvance,
  bandsWithHostLeading,
} from '../../web/preview/inline-table-host-leading.mjs';

test('page-relative alignment is fixed and cannot clamp to occupied flow', () => {
  const source = {
    geometry: { treat_as_character: false, vertical_offset: 1500 },
    vertical_relative: 1,
    vertical_alignment: 2,
    flow_with_text: true,
    allow_overlap: false,
  };
  const bounds = { anchorY: 400, occupiedBottom: 500, height: 80, pageTop: 100, pageBottom: 1000 };
  const original = structuredClone(source);
  assert.deepEqual(reserveTableVerticalFlow(source, bounds), {
    state: 'reserved',
    requestedY: 900,
    y: 900,
    bottom: 980,
    gap: 400,
  });
  assert.equal(
    reserveTableVerticalFlow(source, { ...bounds, occupiedBottom: 901 }).state,
    'next-page',
  );
  const fresh = reserveTableVerticalFlow(source, {
    ...bounds,
    anchorY: 1100,
    occupiedBottom: 1100,
    pageTop: 1100,
    pageBottom: 2000,
  });
  assert.equal(fresh.y, 1900);
  assert.equal(fresh.bottom, 1980);
  assert.equal(
    reserveTableVerticalFlow({ ...source, vertical_alignment: 0 }, bounds).state,
    'next-page',
  );
  assert.equal(
    reserveTableVerticalFlow(
      { ...source, vertical_alignment: 1 },
      { ...bounds, occupiedBottom: 100 },
    ).y,
    530,
  );
  assert.equal(
    reserveTableVerticalFlow(
      { ...source, geometry: { ...source.geometry, vertical_offset: 0xffffffff } },
      bounds,
    ).error,
    'TablePageAnchorOverflow',
  );
  assert.equal(
    reserveTableVerticalFlow({ ...source, vertical_alignment: 3 }, bounds).error,
    'UnsupportedTableVerticalFlow',
  );
  assert.deepEqual(source, original);
});

test('only a moved captioned first band can lose a positive gap on an empty column', () => {
  const source = {
    geometry: { treat_as_character: false, vertical_offset: 1500 },
    vertical_relative: 2,
    vertical_alignment: 0,
    flow_with_text: true,
    has_caption: true,
    allow_overlap: false,
  };
  const bounds = { anchorY: 100, occupiedBottom: 100, height: 890, pageTop: 100, pageBottom: 1000 };
  const retry = { ...bounds, movedFirstBand: true };
  assert.equal(reserveTableVerticalFlow(source, bounds).state, 'next-page');
  assert.deepEqual(reserveTableVerticalFlow(source, retry), {
    state: 'reserved',
    requestedY: 120,
    y: 100,
    bottom: 990,
    gap: 0,
  });
  assert.equal(reserveTableVerticalFlow(source, { ...retry, height: 880 }).gap, 20);
  assert.equal(
    reserveTableVerticalFlow(source, { ...retry, height: 901 }).error,
    'TableVerticalFlowHeightOverflow',
  );
  assert.equal(
    reserveTableVerticalFlow(source, { ...retry, occupiedBottom: 105 }).state,
    'next-page',
  );
  for (const change of [{ has_caption: false }, { allow_overlap: true }])
    assert.equal(reserveTableVerticalFlow({ ...source, ...change }, retry).state, 'next-page');
});

test('하단에 고정한 표와 조판 기준 문단은 앞 문단 아래에 한 줄이 들어가야 같은 쪽에 남는다', () => {
  const host = {
    text: '\ufffc',
    section: 0,
    paragraph: 1,
    paragraphShape: { spacingFormat: 'hwpx', legacySpacingKind: 0, legacySpacing: 160 },
  };
  const source = {
    geometry: { treat_as_character: false, vertical_offset: 0 },
    hold_anchor: true,
    flow_with_text: true,
    allow_overlap: false,
    text_wrap: 1,
    vertical_relative: 1,
    vertical_alignment: 2,
  };
  const table = { section: 0, hostParagraph: 1, anchorUnit: 0, sourceGeometry: source };
  const page = { y: 100, height: 1000 };
  const measure = () => ({ width: 0, height: 16 });
  function place(anchorY, item = table, p = host) {
    const row = { tableVerticalSource: item.sourceGeometry };
    const entry = { heldAnchorAdvance: heldTableAnchorAdvance(item, p, measure) };
    bandsWithHostLeading({ rows: [row] }, entry);
    return reserveTableVerticalFlow(row.tableVerticalSource, {
      anchorY,
      occupiedBottom: anchorY,
      anchorAdvance: row.heldAnchorAdvance,
      height: 400,
      pageTop: page.y,
      pageBottom: page.y + page.height,
    });
  }
  assert.equal(place(675).state, 'next-page');
  const hwp = {
    ...table,
    tableNode: 5,
    sourceGeometry: { ...source, hold_anchor: null },
    layoutSource: { prevent_page_break: 1 },
  };
  const p = { ...host, paragraphShape: { ...host.paragraphShape, spacingFormat: 'hwp5' } };
  assert.equal(place(675, hwp, p).state, 'next-page');
  assert.equal(place(674.4, hwp, p).state, 'reserved');
  for (const value of [0, undefined, -1, 2, true])
    assert.equal(
      place(675, { ...hwp, layoutSource: { prevent_page_break: value } }, p).state,
      'reserved',
    );
  const end = { ...hwp, anchorUnit: 1 };
  const field = {
    ...p,
    text: '»\ufffc',
    sourceOffsets: [
      { at: 0, source: 0 },
      { at: 1, source: 8 },
      { at: 2, source: 16 },
    ],
  };
  const before = structuredClone(field);
  function line(paragraph) {
    const measured = measureBlockTableHost(
      paragraph,
      [{ table: end, tableIndex: 0 }],
      800,
      measure,
      4,
    );
    assert.equal(measured.state, 'measured');
    assert.deepEqual(measured.sequence[1], { tableIndex: 0 });
    return measured.sequence[0];
  }
  const mark = line(field);
  assert.equal(isZeroAdvanceTextAnchor(mark), true);
  assert.deepEqual([mark.startUnit, mark.endUnit, mark.text], [0, 1, '»']);
  assert.equal(place(675, end, field).state, 'next-page');
  assert.deepEqual(field, before);
  for (const plain of [
    {
      ...field,
      sourceOffsets: [
        { at: 0, source: 0 },
        { at: 1, source: 1 },
        { at: 2, source: 9 },
      ],
    },
    { ...field, sourceOffsets: undefined },
    { ...field, text: '글\ufffc' },
  ]) {
    assert.ok(line(plain).height > 0);
    assert.equal(place(675, end, plain).state, 'reserved');
  }
  assert.equal(isZeroAdvanceTextAnchor({ ...mark, heldFieldEnd: false }), false);
  assert.equal(isZeroAdvanceTextAnchor({ ...mark, boundaries: [{ x: 0 }, { x: 10 }] }), false);
  assert.equal(place(674.4).state, 'reserved');
  assert.equal(place(680, table, { ...host, text: '\ufffc글' }).state, 'reserved');
  for (const change of [
    { hold_anchor: false },
    { allow_overlap: true },
    { text_wrap: 0 },
    { flow_with_text: false },
  ]) {
    assert.equal(
      place(680, { ...table, sourceGeometry: { ...source, ...change } }).state,
      'reserved',
    );
  }
  assert.equal(place(1099).state, 'next-page');
  assert.equal(place(674.4).gap, 700 - 674.4);
  assert.equal(place(page.y).y, 700);
  assert.equal(heldTableAnchorAdvance(table, host, measure), 25.6);
  assert.equal(heldTableAnchorAdvance(table, host, undefined), 0);
  const full = {
    anchorY: 100,
    occupiedBottom: 100,
    anchorAdvance: 25.6,
    height: 1000,
    pageTop: 100,
    pageBottom: 1100,
  };
  assert.equal(reserveTableVerticalFlow(source, full).y, 100);
  assert.equal(
    reserveTableVerticalFlow(source, { ...full, anchorAdvance: NaN }).state,
    'unavailable',
  );
});

test('하단 표 뒤 마지막 빈 문단은 기준 줄 아래의 빈자리에 남고 명시한 쪽 나눔은 유지한다', () => {
  const setting = {
    gutter_type: 'left_only',
    width: 37500,
    height: 60000,
    orientation: 'widely',
    duplicate_margins: 0,
    margin: { left: 0, right: 0, top: 0, bottom: 0, header: 0, footer: 0, gutter: 0 },
  };
  const tableVerticalSource = {
    geometry: { treat_as_character: false, vertical_offset: 0 },
    vertical_relative: 1,
    vertical_alignment: 2,
    flow_with_text: true,
    allow_overlap: false,
    hold_anchor: true,
    text_wrap: 1,
  };
  const first = { kind: 'gap', section: 0, paragraph: 0, height: 385 };
  const band = {
    kind: 'gap',
    section: 0,
    paragraph: 1,
    bandOrdinal: 0,
    tableVerticalSource,
    heldAnchorAdvance: 25.6,
    height: 400,
  };
  const empty = {
    kind: 'text',
    text: '',
    startUnit: 0,
    endUnit: 0,
    section: 0,
    paragraph: 2,
    height: 25.6,
  };
  const place = (last = empty, change = {}, table = band, rest = []) => {
    const layout = paginateBodyRows(
      [first, table, last, ...rest],
      setting,
      [0, 1, 2, 3].map((paragraph) => ({
        section: 0,
        paragraph,
        top_level: true,
        column_break: false,
        page_break: false,
        single_column: true,
        ...(paragraph === 2 ? change : {}),
      })),
    );
    assert.equal(layout.state, 'paginated', layout.error);
    return layout;
  };
  const layout = place();
  assert.deepEqual(
    layout.rows.map((r) => r.pageOrdinal),
    [0, 1, 1],
  );
  assert.equal(layout.rows[2].y, layout.rows[1].y + 25.6);
  assert.equal(layout.rows[1].verticalReservationGap, 400);
  assert.equal(place(empty, { page_break: true }).pages.length, 3);
  assert.equal(place({ ...empty, text: '끝', endUnit: 1 }).pages.length, 3);
  assert.equal(place(empty, {}, { ...band, height: 760 }).pages.length, 3);
  assert.equal(place(empty, {}, band, [{ ...empty, paragraph: 3 }]).rows[2].pageOrdinal, 2);
});
