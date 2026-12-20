import assert from 'node:assert/strict';
import test from 'node:test';
import { isSplitPictureContinuation, pictureCellMembers } from '../../js/picture-cell-members.mjs';

function splitCell() {
  const address = { tableNode: 10, listNode: 11, row: 0, column: 0, rowSpan: 1, columnSpan: 1 };
  const cell = {
    ...address,
    paragraphs: [1, 2],
    layoutSource: { table_record_node: 10, list_node: 11 },
  };
  return {
    format: 'hwp5',
    tables: [
      {
        section: 0,
        tableNode: 10,
        hostParagraph: 0,
        anchorSource: { paragraph: 0, table_record_node: 10, control_node: 9 },
        cells: [cell],
      },
    ],
    paragraphs: ['첫', ' 행'].map((text, i) => ({
      text,
      section: 0,
      paragraph: i + 1,
      tableCell: address,
      currentReference: {
        section: 0,
        kind: i ? 'generated' : 'original',
        id: i ? '7' : '12',
        scope: 'a',
        epoch: '3',
      },
    })),
    currentParagraphFlows: [1, 2].map((paragraph) => ({
      section: 0,
      paragraph,
      host: 'table_cell',
      list_node: 11,
      parent_node: 9,
      top_level: false,
      source_node: paragraph === 1 ? 12 : null,
      generated: paragraph === 2,
      template_node: 12,
      break_flags: 0,
    })),
  };
}

test('a live split binds one current continuation for insertion only', () => {
  const content = splitCell(),
    cell = content.tables[0].cells[0];
  for (const row of content.paragraphs) {
    assert.equal(pictureCellMembers(content, cell, row), null);
    assert.deepEqual(pictureCellMembers(content, cell, row, 'insert'), content.paragraphs);
    assert.equal(isSplitPictureContinuation(content, row), row.paragraph === 2);
  }
});

test('a generated paragraph must remain with its original cell and template', () => {
  for (const mutate of [
    (c) => c.currentParagraphFlows[1].template_node++,
    (c) => (c.currentParagraphFlows[1].source_node = 12),
    (c) => c.currentParagraphFlows[1].list_node++,
    (c) => c.currentParagraphFlows[1].parent_node++,
    (c) => (c.currentParagraphFlows[1].break_flags = 1),
    (c) => (c.currentParagraphFlows[1].generated = false),
    (c) => c.currentParagraphFlows.reverse(),
    (c) => (c.paragraphs[1].currentReference.scope = 'b'),
    (c) => (c.paragraphs[1].currentReference.epoch = '4'),
    (c) => (c.paragraphs[1].currentReference.id = '0'),
    (c) => (c.paragraphs[1].currentReference.id = '4294967296'),
    (c) => (c.paragraphs[0].text += '\ufffc'),
    (c) => c.tables[0].cells[0].paragraphs.reverse(),
    (c) => c.tables[0].cells.push(c.tables[0].cells[0]),
  ]) {
    const content = splitCell();
    mutate(content);
    assert.equal(
      isSplitPictureContinuation(content, content.paragraphs[1]),
      false,
      mutate.toString(),
    );
  }
});
