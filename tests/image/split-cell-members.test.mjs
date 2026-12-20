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

function repeatedSplit() {
  const c = splitCell();
  c.tables[0].cells[0].paragraphs.push(3, 4);
  for (const [paragraph, id, text] of [
    [3, '9', ''],
    [4, '8', '한😀&'],
  ]) {
    const peer = c.paragraphs[1];
    c.paragraphs.push({
      ...peer,
      paragraph,
      text,
      currentReference: { ...peer.currentReference, id },
    });
    c.currentParagraphFlows.push({ ...c.currentParagraphFlows[1], paragraph });
  }
  return c;
}

test('all generated members must share the same source and have distinct current IDs', () => {
  const c = repeatedSplit();
  const cell = c.tables[0].cells[0];
  for (const row of c.paragraphs) {
    assert.equal(pictureCellMembers(c, cell, row), null);
    assert.deepEqual(pictureCellMembers(c, cell, row, 'insert'), c.paragraphs);
    assert.equal(isSplitPictureContinuation(c, row), row.paragraph !== 1);
  }
  for (const mutate of [
    (x) => (x.paragraphs[3].currentReference.id = '7'),
    (x) => (x.paragraphs[2].currentReference.scope = 'other'),
    (x) => (x.paragraphs[3].currentReference.epoch = '2'),
    (x) => (x.paragraphs[2].text = '\ufffc'),
    (x) => x.currentParagraphFlows[3].template_node++,
    (x) => (x.currentParagraphFlows[2].break_flags = 1),
    (x) => (x.currentParagraphFlows[1].generated = false),
    (x) => {
      Object.assign(x.currentParagraphFlows[3], {
        generated: false,
        source_node: 15,
        template_node: 15,
      });
      Object.assign(x.paragraphs[3].currentReference, { kind: 'original', id: '15' });
    },
  ]) {
    const x = repeatedSplit();
    mutate(x);
    for (const row of x.paragraphs) {
      assert.equal(pictureCellMembers(x, x.tables[0].cells[0], row, 'insert'), null);
      assert.equal(isSplitPictureContinuation(x, row), false);
    }
  }
});
