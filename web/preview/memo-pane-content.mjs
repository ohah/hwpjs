import { showsNoteNumber } from './automatic-number-content.mjs';
import { selectHwp5MemoPane } from './hwp5-memo-pane-content.mjs';

const key = (section, paragraph) => `${section}:${paragraph}`;

/** The engine counts paragraphs from one. */
function memoText(text, paragraphAt) {
  if (!text) return {};
  const point = ({ paragraph, unit }) => ({
    paragraph: paragraph - 1,
    unit: unit + (showsNoteNumber(paragraphAt(paragraph - 1)) ? 1 : 0),
  });
  return { text: { start: point(text.start), end: point(text.end) } };
}

/** The memos of a document and the document without them. The body never flows around a memo. */
export function selectMemoPane(content) {
  return content.format === 'hwp5' ? selectHwp5MemoPane(content) : selectHwpxMemoPane(content);
}

function selectHwpxMemoPane(content) {
  const fail = (error) => ({ state: 'unavailable', error });
  const flows = content.paragraphFlows ?? [];
  if (!flows.some((flow) => flow.memo_context)) return { state: 'selected', content, groups: [] };
  const paragraphs = new Map(
    content.paragraphs.map((row) => [key(row.section, row.paragraph), row]),
  );
  const groups = new Map(),
    members = new Set();
  for (const flow of flows) {
    const memo = flow.memo_context;
    if (!memo) continue;
    const id = key(flow.section, flow.paragraph),
      paragraph = paragraphs.get(id);
    if (
      !paragraph ||
      members.has(id) ||
      flow.top_level !== false ||
      flow.host !== 'other' ||
      paragraph.clipped ||
      paragraph.tableCell ||
      paragraph.drawingText ||
      paragraph.text.includes('\ufffc')
    )
      return fail('UnsupportedMemoPaneContent');
    members.add(id);
    const node = key(flow.section, memo.field_node);
    if (!groups.has(node)) {
      const anchor = flows.find(
        (row) => row.section === flow.section && row.source_node === memo.anchor_node,
      );
      groups.set(node, {
        section: flow.section,
        memoNode: memo.field_node,
        listNode: memo.list_node,
        anchorParagraph: anchor?.paragraph,
        ...memoText(memo.text, (index) => paragraphs.get(key(flow.section, index))),
        ...(memo.writer && { writer: memo.writer }),
        paragraphs: [],
      });
    }
    groups.get(node).paragraphs.push(paragraph);
  }
  const isMember = (row) => members.has(key(row.section, row.hostParagraph ?? row.paragraph));
  // A picture or a table in a memo has no place in the pane yet.
  for (const field of ['tables', 'drawings', 'pictures', 'lines', 'containers', 'equations'])
    if (content[field]?.some(isMember)) return fail('UnsupportedMemoPaneObjects');
  return {
    state: 'selected',
    groups: [...groups.values()],
    content: {
      ...content,
      paragraphs: content.paragraphs.filter((row) => !isMember(row)),
      paragraphFlows: flows.filter((row) => !isMember(row)),
    },
  };
}
