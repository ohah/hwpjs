import { displayUnit } from './text-offsets.mjs';

/** The engine counts a mark or a tab as eight units, and the page as one. */
function memoText(text, paragraphs) {
  if (!text) return {};
  const point = ({ paragraph, unit }) => ({
    paragraph,
    unit: displayUnit(unit, paragraphs.get(paragraph)?.sourceOffsets),
  });
  return { text: { start: point(text.start), end: point(text.end) } };
}

// Native memo identity owns grouping and names the paragraph that a memo is about.
export function attachHwp5Memos(content) {
  content.hwp5Memos = [];
  content.hwp5MemoErrors = [];
  for (const paragraph of content.paragraphs ?? [])
    if (paragraph.memoSource) {
      const source = paragraph.memoSource;
      if (
        paragraph.selectionOwner ===
        `section:${paragraph.section}:memo:${source.memoNode}:list:${source.listNode}`
      )
        paragraph.selectionOwner = null;
      delete paragraph.memoSource;
      delete paragraph.memoLabel;
    }
  const flows = content.currentParagraphFlows ?? [];
  const sections = new Set(flows.filter((row) => row.memo_node != null).map((row) => row.section));
  for (const section of sections) {
    try {
      const paragraphs = new Map();
      for (const row of content.paragraphs ?? []) {
        if (row.section !== section) continue;
        if (paragraphs.has(row.paragraph)) throw new Error('AmbiguousHwp5MemoParagraph');
        paragraphs.set(row.paragraph, row);
      }
      const groups = new Map(),
        seen = new Set();
      for (const row of flows) {
        if (row.section !== section || row.memo_node == null) continue;
        if (seen.has(row.paragraph)) throw new Error('AmbiguousHwp5MemoParagraph');
        seen.add(row.paragraph);
        const paragraph = paragraphs.get(row.paragraph);
        if (!paragraph || paragraph.clipped) throw new Error('MissingHwp5MemoParagraph');
        if (
          !Number.isSafeInteger(row.memo_node) ||
          row.memo_node < 0 ||
          !Number.isSafeInteger(row.parent_node) ||
          row.parent_node < 0 ||
          row.host !== 'other' ||
          row.top_level !== false ||
          row.list_node !== row.memo_node + 1 ||
          !Number.isSafeInteger(row.memo_index) ||
          row.memo_index < 0 ||
          row.memo_index > 0xffffffff
        )
          throw new Error('InvalidHwp5MemoIdentity');
        let group = groups.get(row.memo_node);
        if (!group) {
          group = {
            section,
            memoNode: row.memo_node,
            memoIndex: row.memo_index,
            listNode: row.list_node,
            parentNode: row.parent_node,
            ...(row.memo_anchor == null
              ? {}
              : { anchorParagraph: row.memo_anchor, order: row.memo_order }),
            ...memoText(row.memo_text, paragraphs),
            ...(row.memo_writer && { writer: row.memo_writer }),
            paragraphs: [],
          };
          groups.set(row.memo_node, group);
        }
        if (
          group.memoIndex !== row.memo_index ||
          group.listNode !== row.list_node ||
          group.parentNode !== row.parent_node
        )
          throw new Error('ConflictingHwp5MemoIdentity');
        group.paragraphs.push(row.paragraph);
      }
      for (const group of groups.values())
        for (const index of group.paragraphs) {
          const paragraph = paragraphs.get(index);
          paragraph.memoSource = {
            memoNode: group.memoNode,
            memoIndex: group.memoIndex,
            listNode: group.listNode,
          };
          paragraph.selectionOwner = `section:${section}:memo:${group.memoNode}:list:${group.listNode}`;
          paragraph.memoLabel = `구역 ${section + 1} · 메모 ${group.memoIndex} · 문단 ${index + 1}`;
        }
      // The lists keep the order of creation. Readers expect the order of the text.
      const last = Number.MAX_SAFE_INTEGER;
      content.hwp5Memos.push(
        ...[...groups.values()].sort((a, b) => (a.order ?? last) - (b.order ?? last)),
      );
    } catch (error) {
      content.hwp5MemoErrors.push({ section, error: error.message });
    }
  }
  return content;
}
