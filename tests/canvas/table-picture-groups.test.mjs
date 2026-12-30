import assert from 'node:assert/strict';
import test from 'node:test';
import { floatingTableOwnsPictureGroups } from '../../web/preview/floating-table-picture-groups.mjs';

test('only a top-level table using the floating table layout can reserve a picture group', () => {
  const owner = { anchorNode: 8, paragraph: 1, anchorUnit: 0 };
  const source = {
    group_context: null,
    geometry: { treat_as_character: false },
    flow: { text_wrap: 1, text_flow: 0 },
    position: { relations: [2, 3, 0, 0], flags: [false, false, true, null] },
    shape_children: [9, 10, 11].map((node) => ({ node, kind: 'picture' })),
  };
  const body = {
    pictures: [9, 10, 11].map((pictureNode) => ({ section: 0, pictureNode, owner })),
    containers: [{ section: 0, containerNode: 8, hostParagraph: 1, anchorUnit: 0, source }],
    paragraphs: [{ section: 0, paragraph: 1, text: '\ufffc' }],
  };
  const table = {
    section: 0,
    tableNode: 2,
    hostParagraph: 2,
    parentTableNode: null,
    sourceGeometry: { geometry: { treat_as_character: false }, text_wrap: 1, flow_with_text: true },
  };
  for (const [change, expected] of [
    [{}, false],
    [{ flow_with_text: false }, true],
    [{ text_wrap: 0 }, true],
    [{ text_wrap: 4 }, true],
    [{ text_wrap: 0, geometry: { treat_as_character: true } }, false],
  ]) {
    const root = { ...table, sourceGeometry: { ...table.sourceGeometry, ...change } };
    assert.equal(floatingTableOwnsPictureGroups({ ...body, tables: [root] }), expected);
    assert.equal(
      floatingTableOwnsPictureGroups({
        ...body,
        tables: [table, { ...root, tableNode: 3, parentTableNode: 2 }],
      }),
      false,
    );
    assert.equal(
      floatingTableOwnsPictureGroups({ ...body, tables: [root], pictures: body.pictures.slice(1) }),
      false,
    );
  }
});

import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';

test('an inline group follows the overlay cell while the overlay retains its page footprint', () => {
  const zeros = [0, 0, 0, 0];
  const section = 0;
  const table = {
    section,
    tableNode: 7,
    hostParagraph: 0,
    anchorUnit: 0,
    parentTableNode: null,
    rows: 1,
    columns: 1,
    pagination: { page_break: 'none', cell_spacing: 0, repeat_header: false },
    sourceGeometry: {
      geometry: {
        treat_as_character: false,
        width: 7500,
        height: 3750,
        width_relative: 4,
        height_relative: 2,
        horizontal_offset: 750,
        vertical_offset: 1500,
      },
      text_wrap: 2,
      text_flow: 0,
      allow_overlap: true,
      flow_with_text: false,
      z_order: 1,
      in_margin: zeros,
      out_margin: zeros,
      vertical_relative: 1,
      horizontal_relative: 1,
      vertical_alignment: 0,
      horizontal_alignment: 0,
    },
    cells: [
      {
        listNode: 8,
        row: 0,
        column: 0,
        rowSpan: 1,
        columnSpan: 1,
        width: 7500,
        height: 3750,
        paragraphs: [1],
        sourceMargin: { has_margin: false, header: false },
      },
    ],
  };
  const paragraphs = [
    { section, paragraph: 0, text: '\ufffcA' },
    { section, paragraph: 1, text: '\ufffc', tableCell: { tableNode: 7, listNode: 8 } },
  ];
  const root = {
    section,
    containerNode: 9,
    hostParagraph: 1,
    anchorUnit: 0,
    source: {
      container_node: 9,
      group_context: null,
      flow: { text_wrap: 1, outside_margins: zeros },
      geometry: {
        width_relative: 4,
        height_relative: 2,
        width: 750,
        height: 2250,
        treat_as_character: true,
      },
      shape_children: [{ node: 10, kind: 'rectangle' }],
    },
  };
  const content = {
    format: 'hwp5',
    pageSettings: [
      {
        section_ordinal: section,
        width: 15000,
        height: 15000,
        orientation: 'widely',
        gutter_type: 'left_only',
        duplicate_margins: 0,
        margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
      },
    ],
    tables: [table],
    paragraphs,
    paragraphFlows: paragraphs.map(({ paragraph }) => ({
      section,
      paragraph,
      host: paragraph ? 'table_cell' : 'body',
      column_declaration: null,
      single_column: true,
      top_level: !paragraph,
      page_break: false,
      column_break: false,
    })),
    containers: [root],
    pictures: [],
    drawings: [],
  };
  const run = () =>
    layoutPageContent(content, (text) => ({ width: text.length * 6, height: 10 }), 200);
  const page = run();
  assert.equal(page.state, 'paginated', page.error);
  assert.deepEqual(
    page.placedContainers.map((c) => c.rectangle),
    [{ x: 30, y: 40, width: 10, height: 30 }],
  );
  assert.deepEqual(page.tableCollisionFootprints, [
    { section, tableNode: 7, pageOrdinal: 0, rectangle: { x: 30, y: 40, width: 100, height: 50 } },
  ]);
  assert.deepEqual(page.tableCollisionFootprintErrors, []);
  assert.equal(page.rows.find((row) => row.paragraph === 1).inlineGroupPlacements[0].objectNode, 9);
  table.sourceGeometry.geometry.vertical_offset += 750;
  assert.equal(run().placedContainers[0].rectangle.y, 50);
  root.anchorUnit = 1;
  assert.equal(run().error, 'InvalidCellGroupOwner');
  root.anchorUnit = 0;
  root.source.geometry.treat_as_character = false;
  assert.equal(run().error, 'UnsupportedOverlayTableDrawings');
  content.containers = [];
  paragraphs[1].text = 'B';
  table.sourceGeometry.text_wrap = 0;
  paragraphs[0].text = '\ufffc';
  const beside = run();
  assert.equal(beside.state, 'paginated', beside.error);
  assert.deepEqual(beside.tableCollisionFootprints, [
    { section, tableNode: 7, pageOrdinal: 0, rectangle: { x: 30, y: 50, width: 100, height: 50 } },
  ]);
});
