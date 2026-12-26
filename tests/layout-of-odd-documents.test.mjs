import test from 'node:test';
import assert from 'node:assert/strict';
import { cellAnchorUnits } from '../web/preview/cell-anchor-units.mjs';
import { columnReferenceBoxes } from '../web/preview/column-reference-boxes.mjs';
import { withoutOrphanText } from '../web/preview/orphan-drawing-text.mjs';
import { withOutlineWraps } from '../web/preview/outline-wrap.mjs';
import { withTouchingCells } from '../web/preview/spaced-cells.mjs';
import { withUnknownAnchors } from '../web/preview/unknown-anchors.mjs';

const OBJECT = '\ufffc';
const measure = () => ({ width: 10, height: 10 });

test('tight and through objects take a place that the layout knows', () => {
  const shape = (wrap, text) => ({ source: { flow: { text_wrap: wrap }, text } });
  const content = {
    drawings: [shape(4), shape(5, {}), shape(5), shape(1)],
    pictures: [{ flow: { textWrap: 5 } }],
    tables: [{ sourceGeometry: { text_wrap: 5 } }],
  };
  const result = withOutlineWraps(content);
  assert.deepEqual(
    result.drawings.map((item) => item.source.flow.text_wrap),
    [0, 3, 2, 1],
  );
  assert.equal(result.pictures[0].flow.textWrap, 2);
  assert.equal(result.tables[0].sourceGeometry.text_wrap, 3);
  assert.equal(content.drawings[0].source.flow.text_wrap, 4);
  const plain = { drawings: [shape(1)] };
  assert.equal(withOutlineWraps(plain), plain);
});

test('spaced cells keep the size of their table and stand apart again on the page', () => {
  const cell = { width: 1000, height: 500, sourceMargin: { margin: [100, 100, 50, 50] } };
  const table = {
    section: 0,
    tableNode: 7,
    pagination: { cell_spacing: 200 },
    cells: [cell, cell],
    sourceGeometry: {
      geometry: { width: 2600, height: 900 },
      in_margin: [0, 0, 0, 0],
      out_margin: [10, 10, 10, 10],
    },
  };
  const { content, separate } = withTouchingCells({ tables: [table] });
  const [touching] = content.tables,
    { geometry, out_margin: outside } = touching.sourceGeometry;
  assert.equal(touching.pagination.cell_spacing, 0);
  assert.equal(
    touching.cells.reduce((sum, { width }) => sum + width, 0),
    geometry.width,
  );
  // The table and the space around it are as wide as before.
  assert.equal(geometry.width + outside[0] + outside[1], 2600 + 20);
  assert.deepEqual(touching.cells[0].sourceMargin.margin, [200, 200, 150, 150]);
  const [box] = separate({
    boxes: [{ section: 0, tableNode: 7, x: 0, y: 0, width: 16, height: 10 }],
  }).boxes;
  assert.ok(Math.abs(box.x - 100 / 75) < 1e-9 && Math.abs(box.width - (16 - 200 / 75)) < 1e-9);
});

test('an object that nobody can name takes no room beside the tables of its paragraph', () => {
  const content = {
    tables: [{ section: 0, hostParagraph: 0, anchorUnit: 0, parentTableNode: null }],
    pictures: [{ section: 0, paragraph: 0, anchorUnit: 2 }],
    paragraphs: [
      { section: 0, paragraph: 0, text: `${OBJECT}${OBJECT}${OBJECT}글` },
      { section: 0, paragraph: 1, text: `글${OBJECT}` },
    ],
  };
  const known = withUnknownAnchors(content, measure);
  assert.deepEqual(
    known.content.floatingDrawingAnchors.map((item) => [item.paragraph, item.anchorUnit]),
    [[0, 1]],
  );
  assert.equal(known.measure(OBJECT, content.paragraphs[0], 1, 'text').width, 0);
  assert.equal(known.measure(OBJECT, content.paragraphs[1], 1, 'text').width, 10);
});

test('text of a shape that could not be read leaves the pages to the rest', () => {
  const row = (paragraph, drawingNode) => ({
    section: 0,
    paragraph,
    text: '글',
    ...(drawingNode && { drawingText: { drawingNode } }),
  });
  const content = {
    format: 'hwpx',
    paragraphs: [row(0), row(1, 5), row(2, 9)],
    paragraphFlows: [0, 1, 2].map((paragraph) => ({ section: 0, paragraph })),
    drawings: [{ section: 0, drawingNode: 5 }],
    drawingTextSnapshotErrors: [{ section: 0, drawingNode: 9, error: 'Unreadable' }],
  };
  const result = withoutOrphanText(content);
  assert.deepEqual(
    result.content.paragraphs.map((item) => item.paragraph),
    [0, 1],
  );
  assert.equal(result.content.paragraphFlows.length, 2);
  assert.deepEqual(result.content.drawingTextSnapshotErrors, []);
  assert.deepEqual(result.orphans, [{ section: 0, node: 9, kind: 'drawings' }]);
});

test('columns of any kind have places, and settings in a cell take no room', () => {
  const body = { x: 0, y: 0, width: 100, height: 100 };
  for (const kind of ['parallel', 'balanced_newspaper', null]) {
    const columns = columnReferenceBoxes(body, {
      count: 2,
      same_size: true,
      gap: 0,
      direction: 'left',
      kind,
      ambiguous: false,
      sizes: [],
    });
    assert.deepEqual(
      columns.boxes.map((box) => box.x),
      [0, 50],
    );
  }
  const paragraph = {
    paragraph: 3,
    text: `${OBJECT}${OBJECT}${OBJECT}`,
    structuralAnchors: [{ kind: 'column', control_node: 1, paragraph: 3, unit: 0 }],
  };
  assert.deepEqual(cellAnchorUnits(paragraph, new Set([1])), { marks: [0], letters: [2] });
});
