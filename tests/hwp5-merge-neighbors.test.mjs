import assert from 'node:assert/strict';
import test from 'node:test';
import { attachHwp5MergeNeighbors } from '../web/preview/hwp5-merge-neighbors.mjs';

test('the first and the last paragraph of a cell or a note have no neighbour to join', () => {
  const flows = [null, 7, 7, 9, null].map((list, paragraph) => ({
    paragraph,
    top_level: list === null,
    list_node: list,
  }));
  const content = { paragraphs: flows.map(({ paragraph }) => ({ section: 0, paragraph })) };
  attachHwp5MergeNeighbors(content, 0, flows);
  assert.deepEqual(
    content.paragraphs.map((row) => [row.previousMergeParagraph, row.nextMergeParagraph]),
    // Undefined is the paragraph beside it in the list of the section.
    [
      [null, 4],
      [null, undefined],
      [undefined, null],
      [null, null],
      [0, null],
    ],
  );
});
