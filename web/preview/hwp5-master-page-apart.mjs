import { projectHwp5MasterPages } from './hwp5-master-page-projection.mjs';

const NODES = [
  'tableNode',
  'pictureNode',
  'drawingNode',
  'component_node',
  'lineNode',
  'containerNode',
  'equationNode',
  'controlNode',
  'node',
];

/** The section has master pages for both sides, even pages, odd pages. */
const SIDES = 0xe0000000;

/** The document without the paragraphs and objects of its master pages. */
function withoutMasterPages(content) {
  const inside = (section, node) =>
    content.masterPageRanges.some(
      (range) => range.section === section && node >= range.first && node < range.end,
    );
  const gone = new Map(
    content.currentParagraphFlows
      .filter((row) => inside(row.section, row.source_node))
      .map((row) => [`${row.section}:${row.paragraph}`, row.source_node]),
  );
  const isGone = (row) => {
    if (!row || typeof row !== 'object' || !Number.isInteger(row.section)) return false;
    const paragraph = row.hostParagraph ?? row.paragraph;
    if (Number.isInteger(paragraph) && gone.has(`${row.section}:${paragraph}`)) return true;
    return NODES.some((name) => Number.isInteger(row[name]) && inside(row.section, row[name]));
  };
  const result = { ...content, masterPageSources: [], masterPageRanges: [] };
  for (const [name, rows] of Object.entries(content))
    if (Array.isArray(rows) && !['masterPageSources', 'masterPageRanges'].includes(name))
      if (rows.some(isGone)) result[name] = rows.filter((row) => !isGone(row));
  // Column declarations use current_paragraph, not paragraph. Remove a declaration
  // only with its own paragraph, within the very same master list.
  if (content.columnDisplaySources)
    result.columnDisplaySources = content.columnDisplaySources.filter((row) => {
      const node = gone.get(`${row.section}:${row.current_paragraph}`);
      if (node === undefined || node !== row.paragraph_node || !(row.source_node > node))
        return true;
      return !content.masterPageRanges.some(
        (range) =>
          range.section === row.section && node >= range.first && row.source_node < range.end,
      );
    });
  // The flags of the sides belong to what is gone.
  result.sectionSources = content.sectionSources?.map((row) =>
    content.masterPageRanges.some((range) => range.section === row.section)
      ? { ...row, flags: (row.flags & ~SIDES) >>> 0 }
      : row,
  );
  return result;
}

/**
 * Plain text of a master page is laid out with the pages, where it can be typed in. One that holds
 * objects, or that is made another way, is a picture behind the pages: `apart`.
 */
export function hwp5MasterPageProjection(content) {
  const apart = () => ({ content: withoutMasterPages(content), groups: [], apart: true });
  if (!content.masterPageRanges?.length) return projectHwp5MasterPages(content);
  if (content.masterPageRanges.some((range) => range.objects)) return apart();
  try {
    return projectHwp5MasterPages(content);
  } catch {
    return apart();
  }
}
