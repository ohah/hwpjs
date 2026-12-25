import assert from 'node:assert/strict';
import test from 'node:test';
import { frontTextboxes } from '../../web/preview/front-textboxes.mjs';

const shape = (drawingNode, z_order, overrides = {}) => ({
  section: 0,
  drawingNode,
  source: {
    group_context: null,
    geometry: { treat_as_character: false },
    flow: { text_wrap: 3, z_order },
    ...overrides,
  },
});
const placed = (drawingNode, fill = { state: 'solid', color: 0xffffff }) => ({
  section: 0,
  drawingNode,
  fill,
});
const nodes = (content, placedDrawings) =>
  frontTextboxes({ paragraphs: [], ...content }, { placedDrawings }).map(
    (item) => item.drawingNode,
  );

test('filled shapes in front of the text cover it from the lowest to the highest', () => {
  const drawings = [
    shape(1, 5),
    shape(2, 2),
    shape(3, 9),
    shape(4, 1, { flow: { text_wrap: 1, z_order: 1 } }),
    shape(5, 1, { geometry: { treat_as_character: true } }),
    shape(6, 1, { group_context: {} }),
  ];
  const all = [1, 2, 4, 5, 6].map((node) => placed(node));
  // The third one has no fill, so the text shows through it.
  assert.deepEqual(nodes({ drawings }, [...all, placed(3, { state: 'none' })]), [2, 1]);
  assert.deepEqual(nodes({ drawings: [] }, all), []);
});

test('a shape that holds a table is painted with the page', () => {
  const content = {
    drawings: [shape(1, 1), shape(2, 2)],
    paragraphs: [{ section: 0, paragraph: 7, drawingText: { drawingNode: 1 } }],
    tables: [{ section: 0, hostParagraph: 7, tableNode: 50 }],
  };
  assert.deepEqual(nodes(content, [placed(1), placed(2)]), [2]);
});
