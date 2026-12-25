import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEW_DRAWING_SIZE,
  drawingAnchor,
  drawingCenter,
  drawnPolygon,
  drawnRectangle,
  newDrawingBox,
  pageAreaPlace,
  pageAtPoint,
} from '../../web/preview/new-drawing-placement.mjs';

const paper = { x: 20, y: 20, width: 800, height: 1000 };
const page = { ordinal: 0, paper, page: { x: 120, y: 160, width: 600, height: 760 } };
const second = {
  ordinal: 1,
  paper: { ...paper, y: 1040 },
  page: { ...page.page, y: 1180 },
};
const drag = (kind, start, end, even) =>
  newDrawingBox(
    kind,
    paper,
    drawnRectangle(kind, paper, { x: start[0], y: start[1] }, { x: end[0], y: end[1] }, even),
  );

test('a drag in any direction gives the same box from the paper corner', () => {
  const box = { x: 7500, y: 15000, width: 15000, height: 7500 };
  for (const [start, end] of [
    [
      [120, 220],
      [320, 320],
    ],
    [
      [320, 320],
      [120, 220],
    ],
    [
      [320, 220],
      [120, 320],
    ],
  ])
    assert.deepEqual(drag('rectangle', start, end), box);
  // A line keeps its direction.
  assert.deepEqual(drag('line', [120, 220], [320, 320]), box);
  assert.deepEqual(drag('line', [320, 320], [120, 220]), box);
  assert.deepEqual(drag('line', [120, 320], [320, 220]), { ...box, rising: true });
  assert.deepEqual(drag('line', [320, 220], [120, 320]), { ...box, rising: true });
  // The head of an arrow is where the drag ended.
  assert.deepEqual(drag('arrow', [120, 220], [320, 320]), { ...box, arrow: 'end' });
  assert.deepEqual(drag('arrow', [320, 320], [120, 220]), { ...box, arrow: 'start' });
  assert.deepEqual(drag('arrow', [120, 320], [320, 220]), { ...box, rising: true, arrow: 'end' });
  assert.equal(drag('arrow', [120, 420], [121, 220]).arrow, 'start');
  assert.deepEqual(drag('rounded-rectangle', [120, 220], [320, 320]), { ...box, corner: 20 });
});

test('an arc goes around the point where the drag began', () => {
  const box = { x: 7500, y: 15000, width: 15000, height: 7500 };
  for (const [start, end, quadrant] of [
    [[120, 220], [320, 320], 'bottom-right'],
    [[320, 320], [120, 220], 'top-left'],
    [[320, 220], [120, 320], 'bottom-left'],
    [[120, 320], [320, 220], 'top-right'],
  ])
    assert.deepEqual(drag('arc', start, end), { ...box, quadrant });
  assert.deepEqual(drawingCenter(page, { ...box, quadrant: 'bottom-right' }), {
    x: 120 + 200 * Math.SQRT1_2,
    y: 220 + 100 * Math.SQRT1_2,
  });
});

test('a line drawn by hand keeps only the points that it needs', () => {
  const trail = (...corners) =>
    corners.slice(1).flatMap(([x, y], index) => {
      const [fromX, fromY] = corners[index];
      return Array.from({ length: 21 }, (_, step) => ({
        x: fromX + ((x - fromX) * step) / 20,
        y: fromY + ((y - fromY) * step) / 20,
      }));
    });
  const open = drawnPolygon(paper, trail([120, 320], [220, 220], [320, 270]));
  assert.deepEqual(open, {
    x: 7500,
    y: 15000,
    width: 15000,
    height: 7500,
    points: [
      [0, 7500],
      [7500, 0],
      [15000, 3750],
    ],
  });
  // Ends that nearly meet are joined.
  const closed = drawnPolygon(paper, trail([120, 220], [320, 220], [220, 320], [123, 224]));
  assert.deepEqual(closed.points.at(-1), closed.points[0]);
  // A level line has three points and a height too.
  const level = drawnPolygon(paper, trail([120, 220], [320, 220]));
  assert.deepEqual([level.width, level.height, level.points.length], [15000, 1, 3]);
  assert.equal(drawnPolygon(paper, [{ x: 120, y: 220 }]), null);
  // It stays on the paper and within the number of points that a file takes.
  const wild = Array.from({ length: 5000 }, (_, i) => ({ x: 700 + (i % 7) * 40, y: 100 + i / 6 }));
  const kept = drawnPolygon(paper, wild);
  assert.ok(kept.points.length <= 1024 && kept.x + kept.width <= paper.width * 75);
});

test('a press without a drag places a drawing of the usual size on the paper', () => {
  assert.deepEqual(drag('ellipse', [120, 220], [122, 221]), {
    x: 7500,
    y: 15000,
    ...NEW_DRAWING_SIZE,
  });
  const corner = drag('rectangle', [819, 1019], [819, 1019]);
  assert.deepEqual(corner, {
    x: 60000 - NEW_DRAWING_SIZE.width,
    y: 75000 - NEW_DRAWING_SIZE.height,
    ...NEW_DRAWING_SIZE,
  });
  // A drag past the paper stops at its edge.
  assert.equal(drag('rectangle', [720, 220], [2000, 320]).width, 7500);
});

test('lines close to level or upright become so, and Shift keeps sides equal', () => {
  assert.equal(drag('line', [120, 220], [320, 222]).height, 0);
  assert.equal(drag('line', [120, 220], [121, 420]).width, 0);
  assert.equal(drag('line', [120, 220], [320, 230]).height, 750);
  const square = drag('rectangle', [120, 220], [220, 260], true);
  assert.equal(square.width, square.height);
  assert.equal(drag('line', [120, 220], [320, 260], true).height, 0);
  const diagonal = drag('line', [120, 420], [320, 240], true);
  assert.deepEqual([diagonal.width, diagonal.height, diagonal.rising], [15000, 15000, true]);
});

const body = { editable: true, selectionOwner: 'section:0:body' };
const content = {
  format: 'hwpx',
  pageSettings: [{ section_ordinal: 0, margin: { header: 4252, footer: 2835 } }],
  tables: [{ section: 0, tableNode: 9, hostParagraph: 2 }],
  paragraphs: [
    { section: 0, paragraph: 0, ...body },
    { section: 0, paragraph: 1, ...body },
    { section: 0, paragraph: 2, ...body },
    { section: 0, paragraph: 3, editable: true, tableCell: { tableNode: 9 } },
    { section: 0, paragraph: 4, editable: true, selectionOwner: 'section:0:header:1:list:2' },
  ],
};
const row = (paragraph, pageOrdinal, y, startUnit = 0, extra = {}) => ({
  section: 0,
  paragraph,
  pageOrdinal,
  y,
  height: 20,
  startUnit,
  endUnit: startUnit + 10,
  editable: true,
  ...extra,
});
const layout = {
  state: 'paginated',
  pages: [page, second],
  rows: [
    row(0, 0, 160),
    row(1, 0, 400),
    row(1, 1, 1180, 10),
    row(3, 1, 1300),
    row(4, 1, 1100, 0, { pageArea: 'header' }),
  ],
};

test('a drawing is attached to the nearest body paragraph of its own page', () => {
  assert.equal(pageAtPoint(layout, 30, 30), page);
  assert.equal(pageAtPoint(layout, 5, 30), null);
  assert.equal(pageAtPoint({ ...layout, state: 'unavailable' }, 30, 30), null);
  assert.deepEqual(drawingAnchor(content, layout, page, 170), {
    section: 0,
    paragraph: 0,
    unit: 0,
  });
  assert.deepEqual(drawingAnchor(content, layout, page, 900), {
    section: 0,
    paragraph: 1,
    unit: 0,
  });
  // The paragraph goes on from the page before, so its first unit here is used.
  assert.deepEqual(drawingAnchor(content, layout, second, 1180), {
    section: 0,
    paragraph: 1,
    unit: 10,
  });
  // The text of a cell stands for the paragraph that holds the table.
  assert.deepEqual(drawingAnchor(content, layout, second, 1310), {
    section: 0,
    paragraph: 2,
    unit: 0,
  });
  assert.equal(drawingAnchor(content, { ...layout, rows: [] }, page, 170), null);
  assert.deepEqual(drawingCenter(page, { x: 7500, y: 7500, width: 7500, height: 0 }), {
    x: 170,
    y: 120,
  });
});

test('a header or footer area follows the page margins of either format', () => {
  const caret = { section: 0, paragraph: 1, startUnit: 4 };
  assert.deepEqual(pageAreaPlace(content, layout, caret, 1, 'footer'), {
    area: { width: 45000, height: 2835 },
    side: 'odd',
    shown: null,
    anchor: { section: 0, paragraph: 1, unit: 4 },
  });
  // Without a caret on a page the visible page decides, and it shows a header already.
  const second = pageAreaPlace(content, layout, null, 1, 'header');
  assert.deepEqual(second.shown, { section: 0, paragraph: 4, pages: null });
  assert.equal(second.side, 'even');
  // Page numbers can start anywhere.
  const numbered = {
    ...layout,
    pages: layout.pages.map((page) => ({ ...page, number: page.ordinal + 2 })),
  };
  const declared = {
    ...content,
    paragraphFlows: [{ section: 0, paragraph: 4, page_area: { apply: 'odd' } }],
  };
  assert.equal(pageAreaPlace(declared, numbered, null, 1, 'header').side, 'odd');
  assert.equal(pageAreaPlace(declared, numbered, null, 1, 'header').shown.pages, 'odd');
  // A caret in a cell leaves the header to the body text of the page.
  const cell = { section: 0, paragraph: 3, startUnit: 0 };
  assert.deepEqual(pageAreaPlace(content, layout, cell, 0, 'footer').anchor, {
    section: 0,
    paragraph: 1,
    unit: 10,
  });
  const hwp5 = {
    ...content,
    format: 'hwp5',
    pageSettings: undefined,
    pageSources: [{ section: 0, header: 1000, footer: 0 }],
    currentParagraphFlows: [{ section: 0, paragraph: 4, list_node: 9 }],
    pageAreaSources: [{ section: 0, list_node: 9, control_attributes: 1 }],
  };
  assert.equal(pageAreaPlace(hwp5, layout, null, 1, 'header').shown.pages, 'even');
  assert.equal(pageAreaPlace(hwp5, layout, caret, 0, 'header').area.height, 1000);
  assert.equal(pageAreaPlace(hwp5, layout, caret, 0, 'footer'), null);
  assert.equal(pageAreaPlace(content, { state: 'unavailable' }, caret, 0, 'footer'), null);
});
