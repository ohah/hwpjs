import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveComponentWrapReservations } from '../../web/preview/component-wrap-reservations.mjs';
import { layoutDrawingWrapBody } from '../../web/preview/drawing-wrap-body-flow.mjs';
import { cellCutBodyOptionsError } from '../../web/preview/cell-cut-body-options.mjs';
import { sharesOwnLine } from '../../web/preview/object-own-line.mjs';

const page = { x: 0, y: 0, width: 100, height: 100 };
const source = {
  flow: { text_wrap: 1, text_flow: 0, outside_margins: [0, 0, 0, 0] },
  position: { flags: [false, true, false], relations: [2, 3, 0, 0] },
  geometry: { treat_as_character: false },
  group_context: null,
};
const picture = (paragraph) => ({
  section: 0,
  node: 10 + paragraph,
  paragraph,
  anchorUnit: 0,
  source,
});
const reserve = (kind, placed) =>
  resolveComponentWrapReservations(
    [picture(1), picture(2)],
    [],
    {},
    { state: 'collected', footprints: [] },
    ({ paragraph }) => ({
      state: 'placed',
      pageOrdinal: 0,
      rectangle: { x: 0, width: 50, ...placed[paragraph] },
      referenceBoxes: { page },
    }),
    kind,
  );

test('an object is not in the way of one in a paragraph above it', () => {
  // Before the first object pushes the text down, both stand at about the same place.
  const placed = { 1: { y: 10, height: 40 }, 2: { y: 12, height: 30 } };
  const result = reserve('placeholder', placed);
  assert.equal(result.state, 'reserved');
  assert.deepEqual(
    result.reservations.map((row) => [row.hostParagraph, row.rectangle.y]),
    [
      [1, 10],
      [2, 50],
    ],
  );
});

test('a reservation names the paragraph whose own line it leaves alone', () => {
  const [first] = reserve('chart', {
    1: { y: 10, height: 20 },
    2: { y: 60, height: 20 },
  }).reservations;
  assert.equal(first.hostParagraph, 1);
  const row = { kind: 'text', section: 0, paragraph: 1, text: '\ufffc', startUnit: 0, endUnit: 1 };
  assert.equal(sharesOwnLine({ ...row, paragraph: 2 }, first), false);
});

test('a line of nothing but anchors stays where it is beside an object', () => {
  const drawing = { section: 0, drawingNode: 11, hostParagraph: 1, anchorUnit: 0, source };
  const heights = [];
  const body = { state: 'paginated', limited: false, rows: [], pages: [] };
  const result = layoutDrawingWrapBody(
    [drawing],
    [],
    ({ rowY }) => {
      if (rowY)
        for (const height of [0, 10])
          heights.push(
            rowY(
              { kind: 'text', section: 0, paragraph: 3, text: '\ufffc', height },
              { y: 20, pageOrdinal: 0, column: page },
            ),
          );
      return body;
    },
    {
      placeholders: true,
      resolveReservations: () => ({
        state: 'reserved',
        reservations: [
          {
            section: 0,
            drawingNode: 11,
            hostParagraph: 1,
            pageOrdinal: 0,
            rectangle: { x: 0, y: 10, width: 50, height: 40 },
            flow: { textWrap: 1, textFlow: 0, outsideMargins: [0, 0, 0, 0] },
          },
        ],
      }),
    },
  );
  assert.equal(result.state, 'paginated');
  assert.deepEqual(heights.slice(0, 2), [20, 50]);
});

test('cut table cells take lines kept clear of objects only where they are planned with them', () => {
  const options = { rowY: () => 0 };
  assert.equal(cellCutBodyOptionsError(options), 'custom-body-flow');
  assert.equal(cellCutBodyOptionsError(options, { positionedRows: true }), null);
});
