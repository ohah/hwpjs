import { hwpUnitPixels as px } from './hwp-units.mjs';
import { hwp5LineSpacing } from './hwp5-line-spacing.mjs';
import { hwp5PageGeometry } from './hwp5-page-geometry.mjs';
import { pageSequenceReference } from './page-sequence-reference.mjs';
import { paragraphLineGeometry, paragraphReferenceGeometry } from './paragraph-geometry.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';
import { tableAnchorCoverage } from './table-anchor-coverage.mjs';
import { matchesFields, unsplitGridSources } from './hwp5-unsplit-grid-source.mjs';

const near = (a, b) => Number.isFinite(a) && Number.isFinite(b) && Math.abs(a - b) < 1e-8;
const rect = (a, b, equal = near) =>
  ['x', 'y', 'width', 'height'].every((k) => equal(a?.[k], b[k]));
const inside = (a, b) =>
  a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;

function paperMatches(content, layout, before) {
  const [source] = content.pageSources,
    [col] = content.columnSources;
  if (
    content.pageSources.length !== 1 ||
    source.section !== 0 ||
    source.flags !== 0 ||
    source.gutter !== 0 ||
    content.columnSources.length !== 1 ||
    content.columnDisplaySources.length !== 1 ||
    col.current_paragraph !== before.paragraph ||
    col.paragraph_node !== Number(before.currentReference.id) ||
    col.section !== 0 ||
    col.count !== 1 ||
    col.kind !== 0 ||
    col.direction !== 0 ||
    col.extra_bytes !== 0 ||
    col.flags !== 0x1004 ||
    col.spacing !== 0 ||
    col.columns.length ||
    col.same_width !== true ||
    !layout.pages.length
  )
    return false;
  const bottom = layout.pages.at(-1).paper;
  if (!near(layout.height, bottom.y + bottom.height)) return false;
  const setting = hwp5PageGeometry(source);
  return layout.pages.every((page, i) => {
    const ref = pageSequenceReference(setting, i);
    return (
      ref.state === 'placed' &&
      page.section === 0 &&
      page.ordinal === i &&
      page.columns.length === 1 &&
      rect(page.paper, ref.boxes.paper, Object.is) &&
      rect(page.page, ref.boxes.page, Object.is) &&
      rect(page.columns[0], page.page, Object.is)
    );
  });
}

function placed(item, page) {
  const ref = item.referenceBoxes;
  return (
    item.section === 0 &&
    item.pageOrdinal === page.ordinal &&
    item.columnOrdinal === 0 &&
    item.pageClip == null &&
    item.transform == null &&
    !item.pageArea &&
    !item.clipped &&
    item.bandOrdinal == null &&
    !item.repeatedTableHeader &&
    !item.coverageOnly &&
    !item.inlineTableAnchors?.length &&
    item.positionOwnerTableNode == null &&
    item.splitInlineTableNode == null &&
    item.captionNode == null &&
    item.pageFitHeight == null &&
    item.inlineTableAnchor == null &&
    !item.inlineTables?.length &&
    rect(ref?.paper, page.paper, Object.is) &&
    rect(ref?.page, page.page, Object.is) &&
    rect(ref?.column, page.page, Object.is)
  );
}

function fontHeight(p, fonts) {
  let end = 0,
    height = 0;
  for (const range of p.characterRanges) {
    const h = fonts.get(range.charShapeId);
    if (
      !Number.isInteger(h) ||
      h <= 0 ||
      range.start !== end ||
      !Number.isSafeInteger(range.end) ||
      range.end < end ||
      range.end > p.text.length ||
      (range.end === end && end !== p.text.length)
    )
      return null;
    height = Math.max(height, h);
    end = range.end;
  }
  return end === p.text.length && height > 0 ? height : null;
}

function fullLine(r, p, x, width) {
  // 머리표가 있는 줄의 본문은 머리표 칸 뒤에서 시작한다.
  const b = r.boundaries,
    shape = p.paragraphShape,
    start = r.numberPrefix?.kind === 'paragraph-marker' ? r.numberPrefix.width : 0,
    advance = b.at(-1).x;
  const line = paragraphLineGeometry(shape, width, advance, true);
  return (
    r.kind === 'text' &&
    r.paragraph === p.paragraph &&
    r.text === p.text &&
    r.startUnit === 0 &&
    r.endUnit === p.text.length &&
    r.lastLine === true &&
    r.textTop === 0 &&
    matchesFields(r.paragraphShape, shape) &&
    b.length === p.text.length + 1 &&
    b[0].x === start &&
    b.every((v, i) => v.unit === i && Number.isFinite(v.x) && (!i || v.x >= b[i - 1].x)) &&
    near(r.x, x) &&
    near(r.width, line.width) &&
    near(r.paragraphX, line.x) &&
    near(r.paragraphReferenceX, paragraphReferenceGeometry(shape, width).x) &&
    line.x + advance <= width + 1e-8
  );
}

function cellFits(t, c, box, rows, { ps, fonts }) {
  const padding = sourceTableCellInsets(t, c);
  const paragraphs = c.paragraphs.map((i) => ps.get(i));
  if (pageParagraphCoverage(paragraphs, rows).state !== 'complete') return false;
  const x = box.x + padding.left,
    width = box.width - padding.left - padding.right;
  let i = 0,
    used = 0;
  for (const p of paragraphs) {
    const shape = p.paragraphShape,
      font = fontHeight(p, fonts);
    if (!font) return false;
    if (shape.before) {
      const gap = rows[i++],
        h = px(shape.before / 2);
      if (
        gap.kind !== 'gap' ||
        gap.text !== '' ||
        gap.paragraph !== p.paragraph ||
        gap.paragraphBefore !== true ||
        !near(gap.x, x) ||
        !near(gap.y, rows[0].y + used) ||
        !near(gap.height, h)
      )
        return false;
      used += h;
    }
    // Each member is a complete line. The final line ends at ink, with
    // no trailing paragraph advance. Center the whole body between insets.
    const r = rows[i++];
    const h = px(
      p === paragraphs.at(-1) ? font : hwp5LineSpacing(0, shape.legacySpacing, font).advance,
    );
    if (
      !fullLine(r, p, x, width) ||
      !near(r.y, rows[0].y + used) ||
      !near(r.textHeight, px(font)) ||
      !near(r.height, h) ||
      h < r.textHeight - 1e-8
    )
      return false;
    used += h;
  }
  const free = box.height - padding.top - padding.bottom - used;
  return i === rows.length && free >= -1e-8 && near(rows[0].y, box.y + padding.top + free / 2);
}

// An isolated table-only host is consumed as a band. It has a tableAnchors
// entry but no emitted marker row. Its origin is fixed by the prior body
// line, and its following line must start after the host's font leading.
function gridFits(grid, prior, next, index) {
  const { page, layout, fonts } = index;
  const { table: t, host, xs, ys } = grid;
  const { layoutSource: s, tableNode: id } = t;
  const anchors = layout.tableAnchors.filter(
    (a) => a.tableNode === id || a.hostParagraph === host.paragraph,
  );
  const footprints = layout.tableCollisionFootprints.filter((f) => f.tableNode === id);
  if (
    anchors.length !== 1 ||
    !matchesFields(anchors[0], {
      section: 0,
      tableNode: id,
      hostParagraph: host.paragraph,
      anchorUnit: t.anchorUnit,
    }) ||
    !index.coverage.some(
      (r) =>
        r.coverageOnly === true &&
        r.paragraph === host.paragraph &&
        r.pageOrdinal === page.ordinal &&
        r.startUnit === 0 &&
        r.endUnit === 1 &&
        r.text === host.text,
    ) ||
    footprints.length !== 1 ||
    footprints[0].section !== 0 ||
    footprints[0].pageOrdinal !== page.ordinal
  )
    return false;
  const [left, right, top, bottom] = s.outer_margins;
  const width = px(left + s.width + right),
    height = px(top + s.height + bottom);
  const x =
    page.page.x + paragraphLineGeometry(host.paragraphShape, page.page.width, width, true).x;
  const y = prior.y + prior.height;
  const frame = { x, y, width, height },
    font = fontHeight(host, fonts);
  if (
    !font ||
    host.characterRanges.length !== 2 ||
    host.characterRanges[0].end !== 1 ||
    !rect(footprints[0].rectangle, frame) ||
    !inside(frame, page.paper) ||
    y < page.page.y ||
    y + height > page.page.y + page.page.height ||
    // Only the observed 40 HU body overhang is covered. The inset frame
    // must fit the column, including both outer margins.
    (grid === index.merged ? !near(width - page.page.width, px(40)) : !inside(frame, page.page))
  )
    return false;
  const extra = hwp5LineSpacing(0, host.paragraphShape.legacySpacing, s.height, {
    basisHeight: font,
  }).extra;
  if (!near(next.y, y + height + px(extra))) return false;
  for (const c of t.cells) {
    const box = index.boxes.get(c.listNode),
      rows = index.byList.get(c.listNode);
    if (
      !inside(box, page.paper) ||
      !rect(box, {
        x: x + px(left + xs[c.column]),
        y: y + px(top + ys[c.row]),
        width: px(c.width),
        height: px(c.height),
      }) ||
      !cellFits(t, c, box, rows, index)
    )
      return false;
  }
  return true;
}

function bodyLine(p, r, index) {
  const { page, fonts } = index;
  const font = fontHeight(p, fonts),
    height = Math.round(r.textHeight * 75);
  return (
    !!font &&
    height > 0 &&
    r.zoneOrdinal === 0 &&
    near(r.x, page.page.x) &&
    fullLine(r, p, page.page.x, page.page.width) &&
    near(r.textHeight, px(height)) &&
    near(r.spacingBasisHeight ?? r.textHeight, px(font)) &&
    near(
      r.height,
      px(hwp5LineSpacing(0, p.paragraphShape.legacySpacing, height, { basisHeight: font }).advance),
    )
  );
}

function matchesLayout(content, layout, index) {
  const { merged, inset, before, ps } = index,
    spacer = merged.after,
    after = inset.after;
  if (
    layout.state !== 'paginated' ||
    layout.pageLayoutMode !== 'measured-body' ||
    layout.limited !== false ||
    layout.spatialRows !== true ||
    layout.tableCollisionFootprintErrors.length ||
    layout.flowAnchors?.length ||
    layout.repeatedTableHeaderRows?.length ||
    layout.repeatedTableHeaderBoxes?.length ||
    layout.tableCaptionBounds?.length ||
    !paperMatches(content, layout, before)
  )
    return false;
  const selected = new Set([merged.table.tableNode, inset.table.tableNode]);
  const lists = new Map();
  for (const { table } of [merged, inset])
    for (const c of table.cells) lists.set(c.listNode, table.tableNode);
  const boxes = new Map(),
    byList = new Map();
  const preceding = layout.rows.filter((r) => r.paragraph === before.paragraph);
  const bridge = layout.rows.filter((r) => r.paragraph === spacer.paragraph);
  const following = layout.rows.filter((r) => r.paragraph === after.paragraph);
  if (preceding.length !== 1 || bridge.length !== 1 || !following.length) return false;
  const [first] = preceding,
    [between] = bridge,
    [last] = following,
    page = layout.pages[first.pageOrdinal];
  for (const b of layout.boxes) {
    if (
      !selected.has(b.tableNode) &&
      !lists.has(b.listNode) &&
      !selected.has(b.positionOwnerTableNode)
    )
      continue;
    if (
      !placed(b, page) ||
      !lists.has(b.listNode) ||
      lists.get(b.listNode) !== b.tableNode ||
      boxes.has(b.listNode) ||
      b.depth != null
    )
      return false;
    boxes.set(b.listNode, b);
  }
  if (boxes.size !== lists.size) return false;
  for (const r of layout.rows) {
    if (
      r.inlineTableAnchors?.some((a) => selected.has(a.anchor?.tableNode)) ||
      selected.has(r.inlineTableAnchor?.tableNode) ||
      selected.has(r.splitInlineTableNode) ||
      selected.has(r.positionOwnerTableNode) ||
      r.inlineTables?.some((a) => selected.has(a.tableNode))
    )
      return false;
    const owner = ps.get(r.paragraph)?.tableCell;
    if (selected.has(r.tableNode) || lists.has(r.listNode) || selected.has(owner?.tableNode)) {
      if (
        !placed(r, page) ||
        !lists.has(r.listNode) ||
        lists.get(r.listNode) !== r.tableNode ||
        owner?.tableNode !== r.tableNode ||
        owner.listNode !== r.listNode
      )
        return false;
      if (!byList.has(r.listNode)) byList.set(r.listNode, []);
      byList.get(r.listNode).push(r);
    } else if (r.paragraph === merged.host.paragraph || r.paragraph === inset.host.paragraph)
      return false;
  }
  // Between both adjacent body lines only the two cell blocks and
  // the intervening page control may contribute rows.
  const end = layout.rows.indexOf(last);
  const ordered = [first];
  for (const grid of [merged, inset]) {
    for (const c of grid.table.cells) ordered.push(...byList.get(c.listNode));
    ordered.push(grid === merged ? between : last);
  }
  if (
    end !== ordered.length - 1 ||
    layout.rows[end + 1] !== following[1] ||
    ordered.some((r, i) => r !== layout.rows[i] || (i > 0 && r.y < ordered[i - 1].y))
  )
    return false;
  const coverage = tableAnchorCoverage(content, {
    ...layout,
    tableAnchors: layout.tableAnchors.filter((a) => selected.has(a.tableNode)),
  });
  if (coverage.state !== 'covered') return false;
  const proof = { ...index, page, layout, boxes, byList, coverage: coverage.rows };
  if (
    ![first, between, last].every(
      (r) => placed(r, page) && r.tableNode == null && r.listNode == null,
    ) ||
    page !== layout.pages[0] ||
    !near(first.y, page.page.y) ||
    !near(between.textHeight, px(fontHeight(spacer, index.fonts))) ||
    !matchesFields(page.pageNumberPosition, spacer.pageControls[0]) ||
    !bodyLine(before, first, proof) ||
    !bodyLine(spacer, between, proof) ||
    between.boundaries.at(-1).x !== 0 ||
    last.kind !== 'gap' ||
    last.paragraphBefore !== true ||
    !near(last.x, page.page.x) ||
    last.zoneOrdinal !== 0 ||
    last.text !== '' ||
    !near(following[1].x, page.page.x) ||
    following[1].zoneOrdinal !== 0 ||
    following[1].endUnit <= 0 ||
    following[1].endUnit > after.text.length ||
    !near(last.height, px(after.paragraphShape.before / 2)) ||
    following[1]?.startUnit !== 0 ||
    following[1].kind !== 'text' ||
    following[1].tableNode != null ||
    following[1].listNode != null ||
    following[1].text !== after.text.slice(0, following[1].endUnit) ||
    !near(following[1].y, last.y + last.height) ||
    !placed(following[1], page)
  )
    return false;
  return gridFits(merged, first, between, proof) && gridFits(inset, between, last, proof);
}

export function matchesUnsplitInlinePair(content, layout, evidence) {
  try {
    const source = unsplitGridSources(content, evidence);
    return source !== null && matchesLayout(content, layout, source);
  } catch {
    // Missing or inconsistent read/placement evidence cannot authorize output.
    return false;
  }
}
