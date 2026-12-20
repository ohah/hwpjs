import assert from 'node:assert/strict';
import { test } from 'node:test';
import { hwp5PrintCellPictureOwner } from '../../web/preview/print-hwp5-cell-picture.mjs';
import { assertPrintTextboxGlyph } from '../../web/preview/print-textboxes.mjs';
import { verifyInlineCellPicture } from '../../web/preview/print-inline-cell-picture.mjs';

test('HWP5 cell picture follows the physical list across a blank and an original text paragraph', () => {
  const address = { tableNode: 10, listNode: 11, row: 0, column: 0, rowSpan: 1, columnSpan: 1 };
  const cell = {
    ...address,
    paragraphs: [1, 2],
    sourceMargin: { has_margin: true, margin: [0, 0, 0, 0] },
    layoutSource: { table_record_node: 10, list_node: 11 },
  };
  const anchor = { section: 0, tableNode: 10, hostParagraph: 0, anchorUnit: 0 };
  const table = {
    ...anchor,
    cells: [cell],
    anchorSource: { paragraph: 0, table_record_node: 10, control_node: 9 },
  };
  const members = ['', '행\ufffc'].map((text, i) => ({
    section: 0,
    paragraph: i + 1,
    text,
    tableCell: address,
    currentReference: {
      kind: 'original',
      section: 0,
      id: String(12 + 3 * i),
      epoch: '2',
      scope: '1',
    },
  }));
  const flows = members.map(({ section, paragraph, currentReference }) => ({
    section,
    paragraph,
    top_level: false,
    generated: false,
    host: 'table_cell',
    list_node: 11,
    source_node: Number(currentReference.id),
    template_node: Number(currentReference.id),
    parent_node: 9,
  }));
  const content = {
    format: 'hwp5',
    tables: [table],
    paragraphs: [{ section: 0, paragraph: 0, text: '\ufffc' }, ...members],
    currentParagraphFlows: [{ section: 0, paragraph: 0, top_level: true, host: 'body' }, ...flows],
  };
  const picture = {
    section: 0,
    paragraph: 2,
    anchorUnit: 1,
    geometry: { width: 1200, height: 900 },
  };
  const read = () => hwp5PrintCellPictureOwner(content, picture, flows[1], true);
  const owner = read();
  assert.deepEqual(owner.members, members);
  assert.equal(owner.host, members[1]);
  const frame = { ...address, section: 0, pageOrdinal: 0 };
  const parts = members.map(({ paragraph, text }) => ({
    ...frame,
    paragraph,
    text,
    kind: 'text',
    startUnit: 0,
    endUnit: text.length,
  }));
  const box = { ...frame, x: 0, y: 0, width: 160, height: 65 };
  const check = (rows) =>
    verifyInlineCellPicture(
      owner,
      picture,
      {
        rows,
        boxes: [box],
        tableAnchors: [anchor],
      },
      { ordinal: 0 },
      parts[1],
      { x: 18, y: 28, width: 16, height: 12 },
      new Map(),
    );
  assert.ok(check(parts));
  assert.equal(check([parts[1]]), false);
  assert.equal(check([parts[0], ...parts]), false);
  assert.equal(check([{ ...parts[0], endUnit: 1 }, parts[1]]), false);
  assert.equal(check([{ ...parts[0], pageOrdinal: 1 }, parts[1]]), false);
  for (const [object, key, bad] of [
    [flows[0], 'parent_node', 8],
    [flows[0], 'source_node', 15],
    [flows[1], 'template_node', 12],
    [flows[0], 'list_node', 18],
    [flows[0], 'generated', true],
    [members[0].currentReference, 'id', '15'],
    [members[0].currentReference, 'epoch', '1'],
    [members[0], 'text', '\ufffc'],
    [cell, 'paragraphs', [2, 1]],
    [cell.layoutSource, 'table_record_node', 11],
    [content, 'currentParagraphFlows', [...content.currentParagraphFlows, flows[0]]],
  ]) {
    const original = object[key];
    object[key] = bad;
    assert.equal(read(), null, key);
    object[key] = original;
  }
});

test('two pictures in one cell exclude both rectangles from every line without covering text between them', () => {
  const address = { section: 0, pageOrdinal: 0, tableNode: 10, listNode: 11 };
  const host = { paragraph: 1, text: '\ufffc글\ufffc가' };
  const rows = [
    { ...address, paragraph: 1, kind: 'text', text: '\ufffc글\ufffc', startUnit: 0, endUnit: 3 },
    { ...address, paragraph: 1, kind: 'text', text: '가', startUnit: 3, endUnit: 4 },
  ];
  const anchor = { section: 0, tableNode: 10, hostParagraph: 0, anchorUnit: 0 };
  const cell = { ...address, x: 0, y: 0, width: 160, height: 60 };
  const pictures = [0, 2].map((anchorUnit) => ({
    section: 0,
    paragraph: 1,
    anchorUnit,
    geometry: { width: 1200, height: 900 },
  }));
  const owner = {
    host,
    inline: true,
    insets: { left: 0, right: 0, top: 0, bottom: 0 },
    table: anchor,
    address,
    run: {
      units: new Map([
        [pictures[0], 0],
        [pictures[1], 9],
      ]),
    },
  };
  const ink = new Map();
  const check = (i, x) =>
    verifyInlineCellPicture(
      owner,
      pictures[i],
      { rows, boxes: [cell], tableAnchors: [anchor] },
      { ordinal: 0 },
      rows[0],
      { x, y: 4, width: 16, height: 12 },
      ink,
    );
  assert.ok(check(1, 40));
  assert.equal(check(1, 64), false);
  assert.equal(check(0, 30), false);
  assert.ok(check(0, 8));
  assert.deepEqual(
    rows.map((row) => ink.get(row).markerUnits),
    [2, 0],
  );
  const glyph = {
    horizontalScale: 1,
    calibration: 1,
    metrics: {
      actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: 6,
      actualBoundingBoxAscent: 0,
      actualBoundingBoxDescent: 6,
    },
  };
  for (const row of rows) {
    const at = (x) => assertPrintTextboxGlyph(ink.get(row), glyph, x, 6);
    assert.throws(() => at(4), /PrintCellPictureTextOverlap/);
    assert.throws(() => at(35), /PrintCellPictureTextOverlap/);
    at(24);
    at(34);
    at(56);
  }
});
