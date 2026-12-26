import assert from 'node:assert/strict';
import test from 'node:test';
import { fillsColumn, sharesOwnLine } from '../../web/preview/object-own-line.mjs';
import { pictureLineRegions } from '../../web/preview/picture-line-regions.mjs';
import { paginateReservedBodyRows } from '../../web/preview/reserved-body-pagination.mjs';
import { tableCellColumnContext } from '../../web/preview/table-cell-column-context.mjs';

const flow = { textWrap: 0, textFlow: 0, outsideMargins: [0, 0, 0, 0] };

test('a gap beside an object that is narrower than any line takes no text', () => {
  const line = { x: 0, y: 10, width: 600, height: 20 },
    beside = (x, width) => pictureLineRegions(line, { x, y: 0, width, height: 90 }, flow).regions;
  // No line of Hancom Office is narrower than 1440 units, which are 19.2 pixels.
  assert.deepEqual(beside(15, 570), []);
  assert.deepEqual(beside(20, 565), [{ x: 0, width: 20 }]);
});

test('an object that leaves no room beside it leaves the empty line of its paragraph alone', () => {
  const column = { x: 0, width: 600 };
  assert.equal(fillsColumn(0, { x: 10, width: 580 }, column), true);
  assert.equal(fillsColumn(0, { x: 30, width: 560 }, column), false);
  assert.equal(fillsColumn(2, { x: 0, width: 600 }, column), false);
  const row = { kind: 'text', section: 0, paragraph: 1, text: '\ufffc' },
    reservation = { section: 0, hostParagraph: 1, flow, fillsColumn: true };
  assert.equal(sharesOwnLine(row, reservation), true);
  assert.equal(sharesOwnLine({ ...row, text: '\ufffc ' }, reservation), false);
});

const setting = {
  width: 45000,
  height: 45000,
  orientation: 'widely',
  gutter_type: 'left_only',
  duplicate_margins: 0,
  margin: { left: 0, right: 0, top: 0, bottom: 0, gutter: 0, header: 0, footer: 0 },
};

test('a shape keeps its size where the lines around an object are measured again', () => {
  // The measure of the caller does not know the shape and gives the sign that stands for it.
  const measure = () => ({ width: 12, height: 20 }),
    text = '\ufffc',
    paragraph = { section: 0, paragraph: 0, text, editable: true };
  const row = {
    kind: 'text',
    section: 0,
    paragraph: 0,
    startUnit: 0,
    endUnit: 1,
    text,
    height: 100,
    textHeight: 90,
    spacingBasisHeight: 20,
    boundaries: [
      { unit: 0, x: 0 },
      // Wider than the page, so it reaches past the end of its line.
      { unit: 1, x: 700 },
    ],
  };
  const body = {
    section: 0,
    paragraph: 0,
    top_level: true,
    single_column: true,
    page_break: false,
    column_break: false,
  };
  const layout = paginateReservedBodyRows([row], setting, [body], [paragraph], [], measure);
  assert.equal(layout.state, 'paginated', JSON.stringify(layout));
  assert.equal(layout.rows[0].inlineObjectInkHeight ?? layout.rows[0].textHeight, 90);
  assert.equal(layout.rows[0].boundaries.at(-1).x, 700);
});

test('a page break set in a cell does not end the page', () => {
  const table = { section: 0, tableNode: 1, pagination: { page_break: 'cell' } },
    cell = { listNode: 2, paragraphs: [3] },
    context = tableCellColumnContext(
      table,
      cell,
      [{ section: 0, paragraph: 3, text: '글', tableCell: { tableNode: 1, listNode: 2 } }],
      [{ section: 0, paragraph: 3, top_level: false, page_break: true, column_declaration: null }],
    );
  assert.equal(context.state, 'selected');
  assert.equal(Object.hasOwn(context, 'pageBreakParagraphs'), false);
});
