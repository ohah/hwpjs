// Memos of a document stand beside its pages, next to the paragraph they are attached to.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decodeParagraphFlow } from '../../js/hwpx-page-settings.mjs';
import { attachHwp5Memos } from '../../web/preview/hwp5-memo-content.mjs';
import { layoutMemoFallback } from '../../web/preview/memo-fallback-layout.mjs';
import { selectMemoPane } from '../../web/preview/memo-pane-content.mjs';
import { attachMemoPane, memoCardRows, memoTitle } from '../../web/preview/memo-pane-layout.mjs';
import { createPlaceholderPageLayout } from '../../web/preview/object-placeholder-layout.mjs';
import { memoTextRects } from '../../web/preview/memo-text-marks.mjs';
import { nearestText } from '../../web/preview/text-geometry.mjs';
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
    ['메모 1', '메모 2'],
  );
});

test('the title of a card names the writer and the time', () => {
  const created = new Date(2026, 3, 4, 9, 5).getTime();
  assert.equal(memoTitle(2, { name: '김 검토', created }), '메모 2 · 김 검토 · 2026. 4. 4. 09:05');
  assert.equal(memoTitle(1, { name: '', created }), '메모 1 · 2026. 4. 4. 09:05');
  assert.equal(memoTitle(1, { name: 'user', created: null }), '메모 1 · user');
  const content = withMemos();
  for (const flow of content.paragraphFlows)
    if (flow.memo_context?.field_node === 12)
      flow.memo_context = { ...flow.memo_context, writer: { name: 'user', created } };
  const titles = layoutPages(content).rows.filter((row) => row.kind === 'label');
  assert.deepEqual(
    titles.map((row) => row.text),
    ['메모 1', '메모 2 · user · 2026. 4. 4. 09:05'],
  );
  for (const flow of content.paragraphFlows)
    if (flow.memo_context?.writer)
      flow.memo_context.writer.name = '긴 이름을 쓰는 검토 담당자 한 사람';
  const [, long] = layoutPages(content).rows.filter((row) => row.kind === 'label');
  assert.match(long.text, /^메모 2 · 긴 이름[^·]*… · 2026\. 4\. 4\. 09:05$/);
});

test('a card stands at the line of its text and a line leads there', () => {
  const content = withMemos();
  const [flow] = content.paragraphFlows.filter((row) => row.memo_context?.field_node === 12);
  // The memo is about the last two letters of 뒤 본문. The engine counts paragraphs from one.
  flow.memo_context = {
    ...flow.memo_context,
    text: { start: { paragraph: 5, unit: 2 }, end: { paragraph: 5, unit: 4 } },
  };
  const layout = layoutPages(content);
  assert.equal(layout.state, 'paginated', layout.error);
  const mark = layout.memoTextMarks.find((entry) => entry.memoNode === 12);
  const box = layout.memoPaneBoxes.find((entry) => entry.memoNode === 12);
  assert.equal(layout.memoTextMarks.length, 1);
  const [rect] = mark.rects;
  assert.equal(mark.rects.length, 1);
  assert.equal(rect.width, 2 * 8);
  assert.ok(box.y >= rect.y && rect.y >= line(layout, 4).y);
  const [from, edge, to] = mark.line;
  assert.deepEqual(from, [rect.x + rect.width, rect.y + rect.height]);
  assert.equal(edge[1], from[1]);
  assert.deepEqual(to, [box.x, box.y + 16]);
});

test('a memo ending after a table keeps its leader on the last text, clear of the object', () => {
  const text = line(layoutPages(withMemos()), 4);
  const object = {
    ...text,
    paragraph: 5,
    text: '\ufffc',
    startUnit: 0,
    endUnit: 1,
    boundaries: [
      { unit: 0, x: 0 },
      { unit: 1, x: 360 },
    ],
    height: 132,
    y: text.y + 40,
  };
  const layout = { rows: [text, object] };
  const mark = (paragraph, unit) =>
    memoTextRects(layout, {
      section: 0,
      text: { start: { paragraph: 4, unit: 2 }, end: { paragraph, unit } },
    });
  const expected = mark(4, 4);
  assert.equal(expected.length, 1);
  assert.deepEqual(mark(5, 1), expected);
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
  // The engine counts each mark as eight units, and the page as one.
  memos[1].memo_text = { start: { paragraph: 0, unit: 8 }, end: { paragraph: 0, unit: 11 } };
  const marks = [
    { at: 0, source: 0 },
    { at: 1, source: 8 },
    { at: 5, source: 19 },
  ];
  const content = attachHwp5Memos({
    paragraphs: [0, 1, 2, 3, 4].map((paragraph) => ({
      section: 0,
      paragraph,
      text: '',
      ...(paragraph === 0 && { sourceOffsets: marks }),
    })),
    currentParagraphFlows: memos,
  });
  assert.deepEqual(content.hwp5MemoErrors, []);
  assert.deepEqual(content.hwp5Memos[0].text, {
    start: { paragraph: 0, unit: 1 },
    end: { paragraph: 0, unit: 4 },
  });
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

test('a click anywhere on a card goes to a line of its memo', () => {
  const layout = layoutPages(withMemos());
  for (const box of layout.memoPaneBoxes) {
    for (const [x, y] of [
      [box.x + 1, box.y + 1],
      [box.x + box.width - 1, box.y + box.height - 1],
    ]) {
      const rows = memoCardRows(layout, x, y);
      const place = nearestText(layout, x, y, rows);
      const line = layout.rows.find((row) => rows(row) && row.paragraph === place.paragraph);
      assert.equal(line.memoPane.memoNode, box.memoNode);
    }
    assert.equal(memoCardRows(layout, box.x - 1, box.y + 1), null);
  }
  assert.equal(memoCardRows({ rows: [] }, 0, 0), null);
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
    (memo) => ({ memo_context: { ...memo, writer: { name: null, created: 1 } } }),
    (memo) => ({ memo_context: { ...memo, writer: { name: 'a', created: -1 } } }),
    (memo) => ({ memo_context: { ...memo, list_node: flow.source_node } }),
    () => ({ host: 'body' }),
    () => ({ top_level: true }),
  ])
    assert.throws(() => decode(change), /InvalidParagraphFlow/);
});

test('memo cards use the same display row budget as the paginated document', () => {
  const selection = selectMemoPane(withMemos());
  const body = layoutPages(selection.content);
  const rows = [...body.rows, ...Array(20001).fill({ kind: 'gap', y: body.height })];
  const layout = { ...body, rows };
  const attached = attachMemoPane(layout, selection, measure);
  assert.equal(attached.state, 'paginated', attached.error);
  assert.equal(attached.memoPaneBoxes.length, 2);
  assert.ok(attached.rows.length > rows.length);
  assert.equal(
    attachMemoPane(layout, selection, measure, { maxRows: rows.length - 1 }).error,
    'InvalidHwp5MemoPaneBounds',
  );
  assert.equal(
    attachMemoPane(layout, selection, measure, { maxRows: rows.length }).error,
    'Hwp5MemoPaneRowLimit',
  );
});
