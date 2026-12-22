import assert from 'node:assert/strict';
import test from 'node:test';
import { pictureCellMembers } from '../../js/picture-cell-members.mjs';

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

test('a live split keeps every paragraph of its original cell', () => {
  const content = splitCell(),
    cell = content.tables[0].cells[0];
  for (const row of content.paragraphs)
    assert.deepEqual(pictureCellMembers(content, cell, row), content.paragraphs);
});

test('a generated paragraph must remain with its original cell and template', () => {
  for (const mutate of [
    (c) => c.currentParagraphFlows[1].template_node++,
    (c) => (c.currentParagraphFlows[1].source_node = 12),
    (c) => c.currentParagraphFlows[1].list_node++,
    (c) => c.currentParagraphFlows[1].parent_node++,
    (c) => (c.currentParagraphFlows[1].generated = false),
    (c) => c.currentParagraphFlows.reverse(),
    (c) => (c.paragraphs[1].currentReference.scope = 'b'),
    (c) => (c.paragraphs[1].currentReference.epoch = '4'),
    (c) => (c.paragraphs[0].text += '\ufffc'),
    (c) => c.tables[0].cells[0].paragraphs.reverse(),
  ]) {
    const content = splitCell();
    mutate(content);
    const cell = content.tables[0].cells[0];
    assert.equal(pictureCellMembers(content, cell, content.paragraphs[1]), null, mutate.toString());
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
  for (const row of c.paragraphs) assert.deepEqual(pictureCellMembers(c, cell, row), c.paragraphs);
  for (const mutate of [
    (x) => (x.paragraphs[3].currentReference.id = '7'),
    (x) => (x.paragraphs[2].currentReference.scope = 'other'),
    (x) => (x.paragraphs[3].currentReference.epoch = '2'),
    (x) => x.currentParagraphFlows[3].template_node++,
    (x) => (x.currentParagraphFlows[1].generated = false),
  ]) {
    const x = repeatedSplit();
    mutate(x);
    for (const row of x.paragraphs)
      assert.equal(pictureCellMembers(x, x.tables[0].cells[0], row), null);
  }
});

test('a source paragraph after a live split keeps its place', () => {
  const c = repeatedSplit();
  Object.assign(c.currentParagraphFlows[3], {
    generated: false,
    source_node: 15,
    template_node: 15,
  });
  Object.assign(c.paragraphs[3].currentReference, { kind: 'original', id: '15' });
  assert.deepEqual(pictureCellMembers(c, c.tables[0].cells[0], c.paragraphs[0]), c.paragraphs);
});
