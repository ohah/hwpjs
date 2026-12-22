// Actual Canvas + Surface; synthetic Core/renderer/source. No Native support claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasSurface } from '../src/surface.ts';
import { formattingFixture, tick } from './multirange-formatting-fixture.mjs';

// Three one-column cells, one under another. Paragraph 2 stays in the body when asked.
async function run(body, { bodyParagraph = false } = {}) {
  const f = formattingFixture();
  const inTable = (index) => !(bodyParagraph && index === 2);
  const paragraphs = f.state().content.paragraphs.map((row, index) => ({
    ...row,
    selectionOwner: inTable(index) ? 'cell:' + (index + 20) : 'section:0:body',
    ...(inTable(index) ? { tableCell: { tableNode: 10, listNode: index + 20 } } : {}),
    currentReference: { kind: 'original', section: 0, paragraph: index },
  }));
  const cells = paragraphs
    .filter((_, index) => inTable(index))
    .map((row, index) => ({
      listNode: index + 20,
      row: index,
      column: 0,
      rowSpan: 1,
      columnSpan: 1,
      width: 100,
      height: 100,
      paragraphs: [row.paragraph],
    }));
  const table = { section: 0, tableNode: 10, rows: cells.length, columns: 1, cells };
  f.install({
    content: {
      ...f.state().content,
      format: 'hwp5',
      limited: false,
      sourceTableCellMergeAvailable: true,
      paragraphs,
      tables: [table],
    },
  });
  f.renderer.viewContent = () => f.state().content;
  const layout = f.renderer.layout;
  f.renderer.layout = () => ({
    ...layout(),
    boxes: cells.map((cell, index) => ({
      section: 0,
      tableNode: 10,
      listNode: cell.listNode,
      x: 20,
      y: index * 32,
      width: 100,
      height: 32,
    })),
  });
  const published = [];
  const acquire = f.editor.acquireInputSurface;
  f.editor.acquireInputSurface = (...args) => {
    const lease = acquire(...args);
    return {
      ...lease,
      publishSelection(target) {
        published.push(target && [target.paragraph, target.startUnit, target.endUnit]);
        return lease.publishSelection(target);
      },
    };
  };
  const surface = createCanvasSurface({ root: f.root, editor: f.editor });
  const block = () => {
    const { cellBlock, cellBlockCount, cellBlockActiveCell } = f.canvas().dataset;
    return [cellBlock, cellBlockCount, cellBlockActiveCell];
  };
  try {
    f.pointer('pointerdown', 0, 1);
    f.pointer('pointerup', 0, 1);
    await tick();
    await body(f, block, published);
    assert.equal(f.messages.length, 0, 'selecting cells sends no edit');
  } finally {
    await surface.dispose();
  }
}
const none = ['', '0', ''];

test('dragging into another cell selects cells and arrows extend the result', () =>
  run(async (f, block) => {
    f.pointer('pointerdown', 0, 1);
    f.pointer('pointermove', 0, 3);
    assert.deepEqual(block(), none);
    f.pointer('pointermove', 1, 2);
    assert.deepEqual(block(), ['extend', '2', '1:0']);
    f.pointer('pointermove', 2, 2);
    assert.deepEqual(block(), ['extend', '3', '2:0']);
    f.pointer('pointermove', 1, 2);
    f.pointer('pointerup', 1, 2);
    await tick();
    assert.deepEqual(block(), ['extend', '2', '1:0']);
    assert.equal(f.input().readOnly, true);
    f.input().dispatchEvent(
      Object.assign(new Event('keydown', { cancelable: true }), { key: 'ArrowDown' }),
    );
    assert.deepEqual(block(), ['extend', '3', '2:0']);
  }));

test('coming back to the first cell selects its text from the same start', () =>
  run(async (f, block, published) => {
    f.pointer('pointerdown', 0, 1);
    f.pointer('pointermove', 2, 0);
    assert.deepEqual(block(), ['extend', '3', '2:0']);
    published.length = 0;
    f.pointer('pointermove', 0, 3);
    assert.deepEqual(block(), none);
    // Two selections in one move race, and the surface then refuses the older one.
    assert.deepEqual(published, [[0, 1, 3]]);
    f.pointer('pointerup', 0, 3);
    await tick();
    const { selection } = f.state();
    assert.deepEqual([selection.paragraph, selection.startUnit, selection.endUnit], [0, 1, 3]);
    assert.equal(f.input().value, 'ABCD');
    assert.equal(f.input().readOnly, false);
  }));

test('leaving the table keeps the nearest cell, and a new press clears the block', () =>
  run(
    async (f, block) => {
      f.pointer('pointerdown', 0, 1);
      f.pointer('pointermove', 2, 3);
      assert.deepEqual(block(), ['extend', '2', '1:0']);
      f.pointer('pointerup', 2, 3);
      await tick();
      f.pointer('pointerdown', 2, 1);
      assert.deepEqual(block(), none);
      f.pointer('pointermove', 1, 1);
      f.pointer('pointerup', 1, 1);
      assert.deepEqual(block(), none, 'a drag that starts in the body stays a text selection');
    },
    { bodyParagraph: true },
  ));

test('composition keeps the drag as text selection', () =>
  run(async (f, block) => {
    f.pointer('pointerdown', 0, 1);
    f.input().dispatchEvent(new Event('compositionstart'));
    f.pointer('pointermove', 1, 2);
    assert.deepEqual(block(), none);
    f.pointer('pointerup', 1, 2);
    f.input().dispatchEvent(new Event('compositionend'));
    await tick();
  }));
