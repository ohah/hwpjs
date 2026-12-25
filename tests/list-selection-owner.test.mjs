import test from 'node:test';
import assert from 'node:assert/strict';
import {
  attachHwp5ListSelectionOwners as attach,
  attachHwpxListSelectionOwners,
} from '../web/preview/list-selection-owner.mjs';
import { createControl } from './hwp5/helpers/note-selection-owner-control.mjs';

const owners = (content) => content.paragraphs.map((row) => row.selectionOwner);

test('HWP5 notes are named after their list, and nothing else of the reply changes', () => {
  const input = createControl();
  const prior = JSON.stringify(input);
  const result = attach(input);
  assert.equal(JSON.stringify(input), prior);
  assert.deepEqual(owners(result), [
    'section:0:body',
    'section:0:footnote:12:list:13',
    'section:0:footnote:19:list:20',
    'section:0:body',
    'section:0:endnote:30:list:31',
    'section:0:endnote:37:list:38',
  ]);
  for (const [index, row] of result.paragraphs.entries()) {
    const old = input.paragraphs[index];
    if (old.selectionOwner) assert.equal(row, old);
    else assert.deepEqual({ ...row, selectionOwner: null }, old);
  }
});

test('the name stays while edits move the epoch and split the paragraph', () => {
  const input = createControl();
  const named = attach(input).paragraphs[1].selectionOwner;
  for (const row of input.paragraphs) row.currentReference.epoch = '9';
  input.paragraphs.splice(2, 0, {
    ...input.paragraphs[1],
    paragraph: 2,
    currentReference: { ...input.paragraphs[1].currentReference, kind: 'generated', id: '1' },
  });
  input.currentParagraphFlows.splice(2, 0, {
    ...input.currentParagraphFlows[1],
    paragraph: 2,
    source_node: null,
    generated: true,
  });
  for (let i = 3; i < input.paragraphs.length; i++) {
    input.paragraphs[i].paragraph += 1;
    input.currentParagraphFlows[i].paragraph += 1;
  }
  const result = attach(input);
  assert.deepEqual(owners(result).slice(1, 3), [named, named]);
});

test('headers and footers are named like notes', () => {
  for (const host of ['header', 'footer']) {
    const input = createControl();
    input.currentParagraphFlows[1].host = host;
    assert.equal(attach(input).paragraphs[1].selectionOwner, `section:0:${host}:12:list:13`);
  }
});

test('the paragraphs of an HWPX memo are named after the memo', () => {
  const memo_context = { anchor_node: 3, field_node: 6, list_node: 9 };
  const row = (paragraph) => ({ section: 0, paragraph, selectionOwner: null });
  const flow = (paragraph, more) => ({
    section: 0,
    paragraph,
    top_level: false,
    host: 'other',
    source_node: 10 + paragraph,
    ...more,
  });
  const content = {
    paragraphs: [row(0), row(1), row(2)],
    paragraphFlowErrors: [],
    paragraphFlows: [flow(0, { memo_context }), flow(1, { memo_context }), flow(2)],
  };
  attachHwpxListSelectionOwners(content);
  const owner = 'section:0:memo:6:list:9';
  assert.deepEqual(owners(content), [owner, owner, null]);
});

for (const [name, change] of Object.entries({
  'a clipped paragraph': (x) => (x.paragraphs[1].clipped = true),
  'a paragraph with two flows': (x) =>
    x.currentParagraphFlows.push(structuredClone(x.currentParagraphFlows[1])),
  'a paragraph without a flow': (x) => x.currentParagraphFlows.splice(1, 1),
  'a list in front of its control': (x) => (x.currentParagraphFlows[1].list_node = 12),
  'a missing control': (x) => (x.currentParagraphFlows[1].parent_node = null),
  'another host': (x) => (x.currentParagraphFlows[1].host = 'other'),
  'a paragraph of the body': (x) => (x.currentParagraphFlows[1].top_level = true),
  'a table cell in the note': (x) => (x.paragraphs[1].tableCell = { tableNode: 12, listNode: 13 }),
}))
  test(name + ' gets no name, and the other notes keep theirs', () => {
    const input = createControl();
    change(input);
    const result = attach(input);
    assert.equal(result.paragraphs[1].selectionOwner, null);
    assert.equal(result.paragraphs[2].selectionOwner, 'section:0:footnote:19:list:20');
  });

test('a reply that is not HWP5 or has no flows is returned as it is', () => {
  for (const change of [{ format: 'hwpx' }, { currentParagraphFlows: [] }]) {
    const input = { ...createControl(), ...change };
    assert.equal(attach(input), input);
  }
});
