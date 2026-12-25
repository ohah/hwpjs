// Memos of a document stand beside its pages, next to the paragraph they are attached to.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeParagraphFlow } from '../../js/hwpx-page-settings.mjs';
import { attachHwp5Memos } from '../../web/preview/hwp5-memo-content.mjs';
import { layoutMemoFallback } from '../../web/preview/memo-fallback-layout.mjs';
import { selectMemoPane } from '../../web/preview/memo-pane-content.mjs';
import { createPlaceholderPageLayout } from '../../web/preview/object-placeholder-layout.mjs';
import { inlineTableHostFixture } from '../helpers/inline-table-host-source-fixture.mjs';

const measure = (text) => ({ width: [...text].length * 8, height: 16 });
const layoutPages = (content) =>
  createPlaceholderPageLayout()(content, measure, 1000, { wideTables: true });

/** Two memos: one of two lines at the last paragraph, and one at the first. */
function withMemos(texts = ['메모 하나', '둘째 줄', '앞 메모']) {
  const content = inlineTableHostFixture('hwpx', 4500);
  for (const flow of content.paragraphFlows) flow.source_node = 10 + flow.paragraph * 10;
  const memos = [
    { anchor_node: 50, field_node: 52, list_node: 53 },
    { anchor_node: 50, field_node: 52, list_node: 53 },
    { anchor_node: 10, field_node: 12, list_node: 13 },
  ];
  for (const [index, text] of texts.entries()) {
    const paragraph = content.paragraphs.length;
    content.paragraphs.push({ ...content.paragraphs[0], paragraph, text });
    content.paragraphFlows.push({
      ...content.paragraphFlows[0],
      paragraph,
      source_node: memos[index].list_node + 1 + index,
      top_level: false,
      host: 'other',
      memo_context: memos[index],
    });
  }
  return content;
}
const line = (layout, paragraph) =>
  layout.rows.find((row) => row.kind === 'text' && row.paragraph === paragraph);

test('the pages of a document with memos are the pages without them', () => {
  const content = withMemos();
  const before = structuredClone(content);
  const layout = layoutPages(content);
  assert.equal(layout.state, 'paginated', layout.error);
  assert.deepEqual(content, before);
  const plain = inlineTableHostFixture('hwpx', 4500);
  const expected = layoutPages(plain);
  assert.deepEqual(layout.pages, expected.pages);
  assert.deepEqual(layout.boxes, expected.boxes);
  assert.deepEqual(
    layout.rows.filter((row) => !row.memoPane),
    expected.rows.toSorted((a, b) => a.y - b.y),
  );
});

test('a memo stands at the height of its paragraph and below the memo before it', () => {
  const layout = layoutPages(withMemos());
  const right = Math.max(...layout.pages.map(({ paper }) => paper.x + paper.width));
  const [first, second] = layout.memoPaneBoxes;
  assert.deepEqual([first.memoNode, second.memoNode], [52, 12]);
  assert.ok(first.x > right && second.x === first.x);
  assert.equal(first.y, line(layout, 4).y);
  assert.ok(second.y >= first.y + first.height);
  assert.ok(second.y > line(layout, 0).y);
  for (const [paragraph, box] of [
    [5, first],
    [6, first],
    [7, second],
  ]) {
    const row = line(layout, paragraph);
    assert.equal(row.memoPane.memoNode, box.memoNode);
    assert.ok(row.y > box.y && row.y + row.height <= box.y + box.height);
  }
  assert.deepEqual(
    layout.rows.filter((row) => row.kind === 'label').map((row) => row.text),
    ['메모 1 · 구역 1', '메모 2 · 구역 1'],
  );
});

test('HWP5 memos follow the text, not the order of their lists', () => {
  const flow = (paragraph, memo_index, memo_anchor, memo_order) => ({
    section: 0,
    paragraph,
    host: 'other',
    top_level: false,
    parent_node: 1,
    memo_node: 20 + memo_index * 10,
    list_node: 21 + memo_index * 10,
    memo_index,
    ...(memo_anchor === undefined ? {} : { memo_anchor, memo_order }),
  });
  const memos = [flow(2, 1, 1, 1), flow(3, 2, 0, 0), flow(4, 3)];
  const content = attachHwp5Memos({
    paragraphs: [0, 1, 2, 3, 4].map((paragraph) => ({ section: 0, paragraph, text: '' })),
    currentParagraphFlows: memos,
  });
  assert.deepEqual(content.hwp5MemoErrors, []);
  assert.deepEqual(
    content.hwp5Memos.map((memo) => [memo.memoIndex, memo.anchorParagraph]),
    [
      [2, 0],
      [1, 1],
      // Its text is not known.
      [3, undefined],
    ],
  );
});

test('the plain view keeps memos beside the text too', () => {
  const layout = layoutMemoFallback(withMemos(), 300, measure);
  assert.equal(layout.memoPaneBoxes.length, 2);
  assert.ok(line(layout, 5).x > 300);
  assert.equal(line(layout, 4).memoPane, undefined);
});

test('a memo with an object in it is not taken apart', () => {
  const content = withMemos(['메모 \ufffc', '둘', '셋']);
  assert.deepEqual(selectMemoPane(content), {
    state: 'unavailable',
    error: 'UnsupportedMemoPaneContent',
  });
  assert.equal(
    layoutMemoFallback(content, 300, measure).memoPaneError,
    'UnsupportedMemoPaneContent',
  );
});

test('the source of a memo names nodes in the order of the file', () => {
  const [flow] = withMemos().paragraphFlows.slice(-1);
  const decode = (change) =>
    decodeParagraphFlow(
      new TextEncoder().encode(
        JSON.stringify([{ ...flow, column_declaration: null, ...change(flow.memo_context) }]),
      ),
    );
  assert.deepEqual(decode(() => ({}))[0].memo_context, flow.memo_context);
  for (const change of [
    (memo) => ({ memo_context: { ...memo, field_node: memo.anchor_node } }),
    (memo) => ({ memo_context: { ...memo, list_node: memo.field_node } }),
    (memo) => ({ memo_context: { ...memo, anchor_node: -1 } }),
    (memo) => ({ memo_context: { ...memo, list_node: flow.source_node } }),
    () => ({ host: 'body' }),
    () => ({ top_level: true }),
  ])
    assert.throws(() => decode(change), /InvalidParagraphFlow/);
});
