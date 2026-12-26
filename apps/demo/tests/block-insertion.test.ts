import test from 'node:test';
import assert from 'node:assert/strict';
import { blockEndRow, blockInsertionPresentation } from '../src/block-insertion.ts';

const body = { section: 0, paragraph: 1, editable: true, selectionOwner: 'section:0:body' };
const box = {
  section: 0,
  paragraph: 2,
  editable: true,
  drawingText: { drawingNode: 5, listNode: 6 },
};
const state = (content: object) => ({ status: 'ready', content }) as any;
const at = (paragraph: number, unit: number) => ({ section: 0, paragraph, unit });

test('a selected block ends in its later paragraph', () => {
  const open = state({ paragraphs: [{ ...body, paragraph: 0 }, body, box] });
  assert.equal(blockEndRow(open, { anchor: at(1, 4), focus: at(0, 1) }), body);
  assert.equal(blockEndRow(open, { anchor: at(1, 2), focus: at(1, 5) }), body);
  // A caret is not a block, and a text that cannot be edited takes nothing.
  assert.equal(blockEndRow(open, { anchor: at(1, 2), focus: at(1, 2) }), null);
  assert.equal(blockEndRow(open, null), null);
  const locked = state({ paragraphs: [{ ...body, editable: false }] });
  assert.equal(blockEndRow(locked, { anchor: at(1, 0), focus: at(1, 1) }), null);
  assert.equal(
    blockEndRow(state({ readOnly: true, paragraphs: [body] }), {
      anchor: at(1, 0),
      focus: at(1, 1),
    }),
    null,
  );
});

test('a block keeps the insertion commands on where the text takes them', () => {
  const off = { enabled: false, reason: '커서가 필요합니다.' };
  assert.equal(blockInsertionPresentation('insert-image', off, body)?.enabled, true);
  assert.equal(blockInsertionPresentation('insert-table', off, box)?.enabled, true);
  assert.equal(blockInsertionPresentation('insert-footnote', off, body)?.enabled, true);
  assert.equal(blockInsertionPresentation('insert-footnote', off, box), off);
  assert.equal(blockInsertionPresentation('insert-page-break', off, body), off);
  assert.equal(blockInsertionPresentation('insert-image', off, null), off);
  const on = { enabled: true };
  assert.equal(blockInsertionPresentation('insert-image', on, body), on);
});
