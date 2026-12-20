import { lineCollisionFootprint } from './line-collision-footprint.mjs';
import { createDirectStrokeDrawingQuery, lineDrawingNode } from './drawing-stroke-selection.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';

const MAX_PAGE_VISITS = 250000;

/** Preserve compositor order while indexing visible items by world-space paper bounds. */
export function indexPrintPageScene(pages, groups) {
  const pageScenes = pages.map(() => Object.fromEntries(groups.map(({ key }) => [key, []])));
  let visits = 0;
  for (const { key, items, bounds } of groups) {
    for (const item of items) {
      const box = bounds(item);
      if (box === null) continue;
      const { y, height } = box;
      const bottom = y + height;
      if (![y, height, bottom].every(Number.isFinite) || height < 0)
        throw Error('InvalidPrintItemBounds');
      let first = 0,
        end = pages.length;
      while (first < end) {
        const middle = (first + end) >>> 1;
        const page = pages[middle];
        if (page.y + page.height <= y) first = middle + 1;
        else end = middle;
      }
      for (let i = first; i < pages.length && pages[i].y < bottom; i++) {
        if (++visits > MAX_PAGE_VISITS) throw Error('PrintSceneVisitBudgetExceeded');
        pageScenes[i][key].push(item);
      }
    }
  }
  return { pageScenes, visits };
}

// Inline pictures use anchor + height for their bottom edge. The following
// line starts at the cell origin plus a cumulative row offset. At a shared
// edge the sums may differ by one floating-point step in page coordinates.
export function inlineCellRowsOverlap(bottom, top) {
  return bottom - top > Math.abs(top) * Number.EPSILON;
}

export function printBoundsContain(frame, left, top, right, bottom) {
  return (
    !!frame &&
    [left, top, right, bottom].every(Number.isFinite) &&
    left <= right &&
    top <= bottom &&
    left >= frame.x &&
    top >= frame.y &&
    right <= frame.x + frame.width &&
    bottom <= frame.y + frame.height
  );
}

export const printDrawingKey = ({ section, drawingNode }) => `${section}:${drawingNode}`;

export function printLineKey({ section, lineNode }) {
  return `${section}:${lineNode}`;
}

export function printLineSources(content) {
  const expected = new Map();
  const lines = content.lines ?? [];
  if (!Array.isArray(lines)) throw Error('PrintObjectCoverageUnverified:lines');

  const query = createDirectStrokeDrawingQuery(content);
  const paragraphFlows =
    content.format === 'hwp5' ? content.currentParagraphFlows : content.paragraphFlows;
  const flows = createProjectionPairIndex(paragraphFlows ?? [], 'section', 'paragraph');
  for (const line of lines) {
    const node = lineDrawingNode(line, content.format);
    const source = query.get(line.section, node)?.row;
    const host = source && flows.find(line.section, source.hostParagraph);
    if (
      line.state !== 'located' ||
      source?.primitive !== 'line' ||
      source.source !== line ||
      host?.count !== 1 ||
      host.first.host !== 'body' ||
      host.first.top_level !== true ||
      line.placement?.geometry?.treatAsCharacter !== false ||
      !Number.isSafeInteger(line.lineNode) ||
      line.lineNode < 0 ||
      !Array.isArray(line.endpoints) ||
      line.endpoints.length !== 2 ||
      (line.endpoints[0]?.[0] === line.endpoints[1]?.[0] &&
        line.endpoints[0]?.[1] === line.endpoints[1]?.[1]) ||
      expected.has(printLineKey(line))
    )
      throw Error('PrintObjectCoverageUnverified:lines');
    expected.set(printLineKey(line), line);
  }
  return expected;
}

export function assertPrintDrawingRoots(
  content,
  lines,
  rectangles,
  ellipses,
  polygons = new Map(),
  textboxes = new Map(),
  pictures = new Map(),
  chartRoots = [],
  groupRoot,
) {
  if (content.format !== 'hwp5') return;
  const keys = [
    ...rectangles.keys(),
    ...ellipses.keys(),
    ...polygons.keys(),
    ...textboxes.keys(),
    ...pictures.keys(),
    ...chartRoots.map((root) => `${root.section}:${root.componentNode}`),
    ...(groupRoot ? [`${groupRoot.section}:${groupRoot.containerNode}`] : []),
    ...Array.from(lines.values(), (line) => `${line.section}:${line.anchorNode}`),
  ];
  const remaining = new Set(keys);
  if (remaining.size !== keys.length) throw Error('PrintObjectCoverageUnverified:hwp5Drawings');
  for (const { section, componentNode } of content.hwp5Drawings ?? [])
    if (!remaining.delete(`${section}:${componentNode}`))
      throw Error('PrintObjectCoverageUnverified:hwp5Drawings');
  if (remaining.size) throw Error('PrintObjectCoverageUnverified:hwp5Drawings');
}

/** Bind each standalone line to its owning sheet before running the clipped painter. */
export function indexPrintLines(pages, content, layers) {
  const expected = printLineSources(content);
  if (layers.behind.length || layers.unavailable.length || layers.front.length !== expected.size)
    throw Error('PrintLinePaintIncomplete');
  const result = pages.map(() => []);
  for (const item of layers.front) {
    const key = printLineKey(item.line);
    const sheet = pages[item.pageOrdinal];
    const footprint = lineCollisionFootprint(item.line, item);
    if (
      expected.get(key) !== item.line ||
      !footprint ||
      sheet?.ordinal !== item.pageOrdinal ||
      sheet.section !== item.line.section
    )
      throw Error(`PrintLinePaintIncomplete:${key}`);
    const { x, y, width, height } = footprint.rectangle;
    if (
      x < sheet.x ||
      y < sheet.y ||
      x + width > sheet.x + sheet.width ||
      y + height > sheet.y + sheet.height
    )
      throw Error(`PrintLineOutsidePaper:${key}`);
    result[item.pageOrdinal].push(item);
    expected.delete(key);
  }
  return result;
}
