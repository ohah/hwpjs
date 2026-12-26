// Names the note, header, footer or memo a paragraph belongs to, so that a selection stays in it.
// The name does not change while text and formatting change. Native references own edits.
import { attachEquationCaptionOwners } from './equation-caption-flow.mjs';

const HOSTS = new Set(['footnote', 'endnote', 'header', 'footer', 'memo']);
const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

const named = (row, host, control, list) =>
  HOSTS.has(host) &&
  uint(control) &&
  uint(list) &&
  control < list &&
  !row.clipped &&
  row.selectionOwner == null &&
  !row.tableCell &&
  !row.tableCaption &&
  !row.drawingText &&
  !row.drawingCaption &&
  !row.createdCell &&
  !row.pageArea
    ? `section:${row.section}:${host}:${control}:list:${list}`
    : null;

const flowsByParagraph = (flows) => {
  const map = new Map();
  for (const flow of flows) {
    const key = `${flow.section}:${flow.paragraph}`;
    // A paragraph with two places has none that can be trusted.
    map.set(key, map.has(key) ? null : flow);
  }
  return map;
};

/** Returns new rows, because the reply's rows may be shared with the reader's cache. */
export function attachHwp5ListSelectionOwners(content) {
  if (content?.format !== 'hwp5' || !content.currentParagraphFlows?.length) return content;
  const flows = flowsByParagraph(content.currentParagraphFlows);
  let changed = false;
  const paragraphs = content.paragraphs.map((row) => {
    const flow = flows.get(`${row.section}:${row.paragraph}`);
    const selectionOwner =
      flow?.top_level === false ? named(row, flow.host, flow.parent_node, flow.list_node) : null;
    if (!selectionOwner) return row;
    changed = true;
    return { ...row, selectionOwner };
  });
  return attachEquationCaptionOwners(changed ? { ...content, paragraphs } : content);
}

/** Called while the reply's own rows are being prepared. */
export function attachHwpxListSelectionOwners(content) {
  if (content.paragraphFlowErrors.length) return;
  const flows = flowsByParagraph(content.paragraphFlows);
  for (const row of content.paragraphs) {
    const flow = flows.get(`${row.section}:${row.paragraph}`);
    if (flow?.top_level !== false) continue;
    const note = flow.note_context?.kind === flow.host ? flow.note_context : null;
    const memo = flow.memo_context;
    const list = memo?.list_node ?? note?.list_node ?? flow.page_area?.list_node;
    if (!(list < flow.source_node)) continue;
    const owner = memo
      ? named(row, 'memo', memo.field_node, list)
      : named(row, flow.host, note?.note_node ?? flow.page_area?.owner_node, list);
    if (owner) row.selectionOwner = owner;
  }
}
