import { hwpUnitPixels as px } from './hwp-units.mjs';
import { hwp5LineSpacing } from './hwp5-line-spacing.mjs';
import { hwp5PageGeometry } from './hwp5-page-geometry.mjs';
import { hwp5TableFlags } from './hwp5-table-flags.mjs';
import { validateNestedTableOwnership } from './nested-table-ownership.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';
import { pageReferenceBoxes } from './page-reference-boxes.mjs';
import { paragraphLineGeometry } from './paragraph-geometry.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { mixedGridTracks } from './hwp5-mixed-grid-tracks.mjs';

const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-8;
const rect = (a, b) => ['x', 'y', 'width', 'height'].every((k) => near(a?.[k], b[k]));
const fits = (a, b) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const positive = (n) => Number.isSafeInteger(n) && n > 0 && n <= 0x7fffffff;
const spacedInCell = ({ paragraphShape: shape, characterRanges }, ink, index) =>
  shape.legacySpacingKind === 0
    ? hwp5LineSpacing(0, shape.legacySpacing, ink, {
        basisHeight: index.fonts.get(characterRanges[0]?.charShapeId),
      })?.advance
    : NaN;
function onPage(item, page) {
  const ref = item.referenceBoxes;
  return (
    item.section === 0 &&
    item.columnOrdinal === 0 &&
    item.pageOrdinal === page.ordinal &&
    item.pageClip == null &&
    item.transform == null &&
    !item.pageArea &&
    !item.clipped &&
    item.bandOrdinal == null &&
    item.splitInlineTableNode == null &&
    rect(ref?.paper, page.paper) &&
    rect(ref?.page, page.page) &&
    rect(ref?.column, page.page)
  );
}

function paperMatches(source, pages) {
  const setting = hwp5PageGeometry(source);
  if (source.section !== 0 || source.flags !== 0 || source.gutter !== 0 || !pages.length)
    return false;
  let y = 20;
  for (const [i, page] of pages.entries()) {
    const ref = pageReferenceBoxes(setting, { x: 20, y }, i);
    if (
      ref.state !== 'placed' ||
      page.ordinal !== i ||
      page.section !== 0 ||
      page.columns.length !== 1 ||
      !rect(page.paper, ref.boxes.paper) ||
      !rect(page.page, ref.boxes.page) ||
      !rect(page.columns[0], ref.boxes.page)
    )
      return false;
    y += ref.boxes.paper.height + 20;
  }
  return true;
}

function currentParagraph(p, index, control = null, list = null) {
  const flow = index.flows.get(p.paragraph),
    ref = p.currentReference;
  return (
    p.section === 0 &&
    !p.clipped &&
    !p.tableCaption &&
    !p.drawingText &&
    !p.drawingCaption &&
    ref.kind === 'original' &&
    ref.scope === index.scope &&
    ref.epoch === index.epoch &&
    ref.section === 0 &&
    ref.id === String(flow.source_node) &&
    flow.generated === false &&
    flow.template_node === flow.source_node &&
    flow.host === (list === null ? 'body' : 'table_cell') &&
    flow.top_level === (list === null) &&
    flow.parent_node === control &&
    flow.list_node === list &&
    !flow.page_break &&
    !flow.column_break
  );
}

function hostMatches(t, grid, page, index, parent) {
  const id = t.hostParagraph,
    p = index.paragraphs.get(id),
    rows = index.byParagraph.get(id);
  const row = rows.at(-1),
    offsets = p.sourceOffsets,
    [left, right, top, bottom] = t.layoutSource.outer_margins;
  const advance = px(grid.width + left + right);
  if (
    !currentParagraph(
      p,
      index,
      parent?.layoutSource.table_node,
      parent ? t.parentListNode : null,
    ) ||
    // Single host run: PARA_HEADER, TEXT, CHAR_SHAPE, LINE_SEG, then CTRL_HEADER.
    index.flows.get(id).source_node + 4 !== t.layoutSource.table_node ||
    p.text !== '\ufffc' ||
    offsets.length !== 2 ||
    offsets[0].at !== 0 ||
    offsets[0].source !== 0 ||
    offsets[1].at !== 1 ||
    offsets[1].source !== 8 ||
    rows.some(
      (r) =>
        !onPage(r, page) ||
        r.inlineTables?.length !== 1 ||
        r.inlineTables[0].unit !== 0 ||
        r.inlineTables[0].tableNode !== t.tableNode,
    ) ||
    row.kind !== 'text' ||
    row.text !== p.text ||
    row.startUnit !== 0 ||
    row.endUnit !== 1 ||
    row.lastLine !== true ||
    row.boundaries.length !== 2 ||
    row.boundaries[0].unit !== 0 ||
    row.boundaries[0].x !== 0 ||
    row.boundaries[1].unit !== 1 ||
    !near(row.boundaries[1].x, advance)
  )
    return false;
  const ink = grid.height + top + bottom;
  if (parent)
    return (
      rows.length === 1 &&
      row.pageOrdinal === index.byParagraph.get(parent.hostParagraph).at(-1).pageOrdinal &&
      row.positionOwnerTableNode === parent.tableNode &&
      // The space below the line stands before the paragraph that follows in the cell.
      (near(row.height, px(ink)) || near(row.height, px(spacedInCell(p, ink, index)))) &&
      near(row.paragraphX, paragraphLineGeometry(p.paragraphShape, row.width, advance, true).x)
    );

  const shape = p.paragraphShape,
    before = shape.before / 2;
  const font = index.fonts.get(p.characterRanges[0].charShapeId);
  if (
    p.tableCell ||
    row.tableNode != null ||
    row.listNode != null ||
    row.zoneOrdinal !== 0 ||
    p.characterRanges.length !== 1 ||
    !positive(font) ||
    !near(row.textHeight, px(font)) ||
    shape.alignment !== 0 ||
    shape.left !== 0 ||
    shape.right !== 0 ||
    !Number.isInteger(shape.indent) ||
    shape.indent > 0 ||
    shape.spacingFormat !== 'hwp5' ||
    shape.modernSpacing.attributes !== 0 ||
    shape.after !== 0 ||
    shape.legacySpacingKind !== 0 ||
    shape.legacySpacing !== 160 ||
    shape.modernSpacing.value !== 160 ||
    !Number.isInteger(shape.before) ||
    before < 0 ||
    rows.length !== (before ? 2 : 1) ||
    (before &&
      (rows[0].kind !== 'gap' ||
        !rows[0].paragraphBefore ||
        !near(rows[0].height, px(before)) ||
        !near(rows[0].x, row.x) ||
        !near(rows[0].y + rows[0].height, row.y))) ||
    row.paragraphX !== 0 ||
    row.paragraphReferenceX !== 0 ||
    !near(row.x, page.page.x) ||
    !near(row.width, page.page.width) ||
    !near(row.pageFitHeight, px(top + grid.height)) ||
    !near(row.height, px(hwp5LineSpacing(0, 160, ink, { basisHeight: font }).advance))
  )
    return false;
  // Anchor the whole host to the preceding body line or the next column top.
  const previous = index.previous.get(id);
  if (!previous || previous.paragraph >= id || !onPage(previous, index.pages[previous.pageOrdinal]))
    return false;
  const y =
    previous.pageOrdinal === page.ordinal
      ? previous.y + previous.height
      : previous.pageOrdinal === page.ordinal - 1
        ? page.page.y
        : NaN;
  return (
    near(rows[0].y, y) && fits({ x: row.x, y: row.y, width: advance, height: px(ink) }, page.paper)
  );
}

function cellBody(c, t, box, page, index, expanded) {
  const ps = c.paragraphs.map((id) => index.paragraphs.get(id));
  const rows = index.byList.get(c.listNode);
  const inset = sourceTableCellInsets(t, c);
  if (
    index.flows.get(ps[0].paragraph).source_node !== c.listNode + 1 ||
    ps.some(
      (p, i) =>
        !currentParagraph(p, index, t.layoutSource.table_node, c.listNode) ||
        (i > 0 && p.paragraph <= ps[i - 1].paragraph) ||
        !['row', 'column', 'rowSpan', 'columnSpan'].every((k) => p.tableCell[k] === c[k]),
    ) ||
    pageParagraphCoverage(ps, rows).state !== 'complete'
  )
    return false;
  const width = box.width - inset.left - inset.right;
  let used = 0,
    last = -1;
  for (const r of rows) {
    if (
      !onPage(r, page) ||
      r.tableNode !== t.tableNode ||
      r.paragraph < last ||
      !(r.height > 0) ||
      !near(r.x, box.x + inset.left) ||
      !near(r.y, rows[0].y + used) ||
      r.y + Math.max(r.height, r.kind === 'text' ? r.textHeight : 0) >
        box.y + box.height - inset.bottom + 1e-8
    )
      return false;
    last = r.paragraph;
    const shape = index.paragraphs.get(last).paragraphShape;
    if (r.kind === 'gap') {
      if (
        !c.paragraphs.includes(last) ||
        !near(r.height, px((r.paragraphBefore ? shape.before : shape.after) / 2))
      )
        return false;
    } else if (
      r.kind !== 'text' ||
      r.textTop !== 0 ||
      !(r.textHeight > 0) ||
      !near(r.width, paragraphLineGeometry(shape, width, 0, r.startUnit === 0).width)
    )
      return false;
    used += r.height;
  }
  const spare = box.height - inset.top - inset.bottom - used;
  if (
    spare < -1e-8 ||
    !near(rows[0].y, box.y + inset.top + (spare * c.sourceVerticalAlignment) / 2)
  )
    return false;
  return (
    !expanded ||
    (rows.length === 2 &&
      near(spare, 0) &&
      rows.every(
        (r, i) =>
          r.kind === 'text' && near(r.height, px(i ? 1000 : 600)) && near(r.height, r.textHeight),
      ))
  );
}

function matchesTable(t, children, index, parent) {
  const grid = mixedGridTracks(t, children, index);
  const row = index.byParagraph.get(t.hostParagraph).at(-1),
    page = index.pages[row.pageOrdinal];
  if (!grid || !hostMatches(t, grid, page, index, parent)) return false;
  const [left, , top] = t.layoutSource.outer_margins;
  const x = row.x + row.paragraphX + px(left),
    y = row.y + px(top);
  const frame = { x, y, width: px(grid.width), height: px(grid.height) };
  // The nested policy allows visible horizontal overflow of a cell. Its
  // entire source rectangle must still be on the very same paper.
  if (!fits(frame, parent ? page.paper : page.page)) return false;
  const { xs, ys } = grid;
  for (const c of t.cells) {
    const { row: i, column: j, rowSpan, columnSpan } = c;
    const w = xs[j + columnSpan] - xs[j],
      h = ys[i + rowSpan] - ys[i];

    const b = index.boxes.get(c.listNode);
    if (
      !onPage(b, page) ||
      b.tableNode !== t.tableNode ||
      (b.depth ?? 0) !== (parent ? 1 : 0) ||
      b.positionOwnerTableNode !== parent?.tableNode ||
      !fits(b, page.paper) ||
      !rect(b, { x: x + px(xs[j]), y: y + px(ys[i]), width: px(w), height: px(h) }) ||
      !cellBody(c, t, b, page, index, grid.expanded === c)
    )
      return false;
  }
  return true;
}

function add(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

function check(content, layout, evidence) {
  if (
    content.format !== 'hwp5' ||
    content.sectionSources.length !== 1 ||
    content.sectionSources[0].section !== 0 ||
    content.sectionSources[0].fileVersion !== 0x05010001 ||
    content.limited !== false ||
    content.currentReferenceErrors.length ||
    content.pageSources.length !== 1 ||
    content.tableGeometryErrors.length ||
    content.tableAnchorErrors.length ||
    content.tableLayoutSourceErrors.length ||
    content.cellLayoutSourceErrors.length ||
    content.tableBindingsErrors.length ||
    content.tablePlacementsErrors.length ||
    content.flowSourceErrors.length ||
    layout.state !== 'paginated' ||
    layout.limited !== false ||
    layout.pageLayoutMode !== 'measured-mixed-inline-body' ||
    layout.tableAnchors?.length ||
    layout.tableCaptionBounds?.length ||
    layout.repeatedTableHeaderRows?.length ||
    layout.repeatedTableHeaderBoxes?.length ||
    !paperMatches(content.pageSources[0], layout.pages) ||
    !Array.isArray(evidence) ||
    !evidence.length ||
    evidence.length > content.tables.length
  )
    return false;

  // Require a bijection between *all* opaque tables and the evidence, then
  // follow each actual child by its physical parent. No order/count shortcut.
  const roots = new Map(),
    children = new Map();
  for (const t of content.tables) {
    if (t.section !== 0) return false;
    const unknown = hwp5TableFlags(t.layoutSource.table_flags).unknown_flags;
    if (unknown) {
      if (unknown !== 0x02000000 || t.parentTableNode != null) return false;
      roots.set(t.tableNode, t);
    } else if (t.parentTableNode != null) add(children, t.parentTableNode, t);
  }
  const pending = new Set(roots.keys());
  for (const e of evidence) {
    if (
      e.section !== 0 ||
      !pending.delete(e.tableNode) ||
      Object.keys(e).length !== 4 ||
      e.rawTableFlags !== roots.get(e.tableNode).layoutSource.table_flags ||
      e.unknownTableFlags !== 0x02000000
    )
      return false;
  }
  if (pending.size) return false;
  const selected = new Set(),
    hosts = new Map(),
    lists = new Map();
  for (const t of content.tables) {
    if (!roots.has(t.tableNode) && !roots.has(t.parentTableNode)) continue;
    if (
      selected.has(t.tableNode) ||
      hosts.has(t.hostParagraph) ||
      (t.parentTableNode != null && children.has(t.tableNode))
    )
      return false;
    selected.add(t.tableNode);
    hosts.set(t.hostParagraph, t.tableNode);
    for (const c of t.cells) {
      if (lists.has(c.listNode)) return false;
      lists.set(c.listNode, t.tableNode);
    }
  }
  for (const t of content.tables)
    if (
      !selected.has(t.tableNode) &&
      (hosts.has(t.hostParagraph) || t.cells.some((c) => lists.has(c.listNode)))
    )
      return false;

  validateNestedTableOwnership(content);
  const ref = content.paragraphs.find((p) => hosts.has(p.paragraph)).currentReference;
  if (!ref.epoch || !ref.scope) return false;
  const index = {
    epoch: ref.epoch,
    scope: ref.scope,
    pages: layout.pages,
    parents: new Map(content.tables.map((t) => [t.tableNode, t.parentTableNode])),
    paragraphs: new Map(content.paragraphs.map((p) => [p.paragraph, p])),
    fonts: new Map(content.characterShapes.map((f) => [f.id, f.height])),
    flows: new Map(content.currentParagraphFlows.map((f) => [f.paragraph, f])),
    byList: new Map(),
    byParagraph: new Map(),
    boxes: new Map(),
    previous: new Map(),
  };
  if (
    index.paragraphs.size !== content.paragraphs.length ||
    index.fonts.size !== content.characterShapes.length ||
    index.flows.size !== content.currentParagraphFlows.length ||
    content.currentParagraphFlows.some((f) => f.section !== 0) ||
    content.paragraphs.some((p) => p.section !== 0)
  )
    return false;
  for (const b of layout.boxes) {
    if (!selected.has(b.tableNode) && !lists.has(b.listNode)) continue;
    if (lists.get(b.listNode) !== b.tableNode || index.boxes.has(b.listNode)) return false;
    index.boxes.set(b.listNode, b);
  }
  if (index.boxes.size !== lists.size) return false;
  let previous;
  for (const r of layout.rows) {
    if (
      r.inlineTables?.some(
        (a) => selected.has(a.tableNode) && hosts.get(r.paragraph) !== a.tableNode,
      ) ||
      selected.has(r.inlineTableAnchor?.tableNode) ||
      selected.has(r.splitInlineTableNode)
    )
      return false;
    if (hosts.has(r.paragraph)) add(index.byParagraph, r.paragraph, r);
    const owner = index.paragraphs.get(r.paragraph)?.tableCell;
    if (selected.has(r.tableNode) || lists.has(r.listNode) || selected.has(owner?.tableNode)) {
      if (
        (r.inlineTables?.length && !hosts.has(r.paragraph)) ||
        (r.positionOwnerTableNode != null &&
          r.positionOwnerTableNode !==
            (roots.has(r.tableNode) ? r.tableNode : index.parents.get(r.tableNode))) ||
        !lists.has(r.listNode) ||
        lists.get(r.listNode) !== r.tableNode ||
        owner?.tableNode !== r.tableNode ||
        owner.listNode !== r.listNode
      )
        return false;
      add(index.byList, r.listNode, r);
    } else if (!r.pageArea && index.flows.get(r.paragraph)?.host === 'body') {
      if (hosts.has(r.paragraph) && !index.previous.has(r.paragraph))
        index.previous.set(r.paragraph, previous);
      previous = r;
    }
  }
  for (const t of roots.values()) {
    const nested = children.get(t.tableNode) ?? [];
    if (
      !matchesTable(t, nested, index) ||
      !nested.every((child) => matchesTable(child, [], index, t))
    )
      return false;
  }
  return true;
}

export function matchesMixedInlineGrids(content, layout, evidence) {
  try {
    return check(content, layout, evidence);
  } catch {
    // An invalid source DTO or missing placement cannot establish coverage.
    return false;
  }
}
