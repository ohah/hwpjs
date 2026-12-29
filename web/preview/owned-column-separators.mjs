import { sourceTableCellInsetUnits } from './table-source-insets.mjs';
import { columnReferenceBoxes } from './column-reference-boxes.mjs';
import { drawingTextTransform } from './drawing-text-transform.mjs';
import { hwpUnitPixels as px } from './hwp-units.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';
import { rowVisualHeight } from './row-geometry.mjs';

export function solidColumnSeparator(source) {
  return (
    source.line_type === 1 &&
    source.line_width === 1 &&
    source.color === 0 &&
    source.extra_bytes === 0
  );
}

const key = (s) => s.section + ':' + s.paragraph;
export const columnSeparatorWidth = (0.12 * 96) / 25.4;
function declaredRules(content) {
  const selected = new Map();
  function add(k, s) {
    selected.set(k, selected.has(k) ? null : s);
  }
  if (content.format === 'hwp5') {
    for (const s of content.columnDisplaySources ?? [])
      if (s.count === 2 && s.line_type !== 0) add(s.section + ':' + s.current_paragraph, s);
  } else if (content.format === 'hwpx') {
    for (const f of content.paragraphFlows ?? [])
      if (
        f.column_changes?.some(
          (change) => change.declaration?.count === 2 && change.declaration.separator != null,
        )
      )
        add(key(f), f);
  }
  return selected;
}

function declaration(content, member, source, current) {
  if (!source) return null;
  if (content.format === 'hwp5') {
    const marker = member.structuralAnchors?.[0];
    if (
      source.display_unit !== 0 ||
      source.display_end !== 1 ||
      source.current_unit !== 0 ||
      source.count !== 2 ||
      source.flags !== 0x1008 ||
      source.kind !== 0 ||
      source.direction !== 0 ||
      !source.same_width ||
      !solidColumnSeparator(source) ||
      source.paragraph_node !== current.get(key(member))?.source_node ||
      member.structuralAnchors?.length !== 1 ||
      marker.kind !== 'column' ||
      marker.control_node !== source.source_node ||
      marker.unit !== 0 ||
      !member.text.startsWith('\ufffc')
    )
      return null;
    return {
      count: 2,
      same_size: true,
      gap: source.spacing,
      ambiguous: false,
      direction: 'left',
      kind: 'newspaper',
    };
  }
  const flow = source;
  const d = flow?.column_declaration;
  return d?.separator === 'solid_black_0_12mm' &&
    d.owner_node === flow.source_node &&
    d.count === 2 &&
    d.same_size === true &&
    flow.column_changes?.length === 1 &&
    flow.column_changes[0].unit === 0 &&
    JSON.stringify(d) === JSON.stringify(flow.column_changes[0].declaration)
    ? d
    : null;
}

function frameFor(content, layout, p) {
  const same = (s) => s.section === p.section;
  if (p.drawingText) {
    const owns = (d) => same(d) && d.drawingNode === p.drawingText.drawingNode;
    const frames = layout.placedDrawings?.filter(owns),
      d = content.drawings?.find(owns);
    if (frames?.length !== 1 || d?.source?.text?.list_node !== p.drawingText.listNode) return null;
    const box = frames[0].rectangle;
    const local = drawingTextTransform(d.source, box);
    if (
      local.state !== 'mapped' ||
      local.transform[0] !== 1 ||
      local.transform[1] !== 0 ||
      local.transform[2] !== 0 ||
      local.transform[3] <= 0
    )
      return null;
    return {
      box,
      width: local.width,
      height: local.height,
      margins: d.source.text.margins,
      transform: local.transform,
      page: frames[0].pageOrdinal,
    };
  }
  const { tableNode, listNode } = p.tableCell;
  const owns = (t) => same(t) && t.tableNode === tableNode;
  const boxes = layout.boxes?.filter((b) => owns(b) && b.listNode === listNode);
  const table = content.tables?.find(owns),
    cell = table?.cells.find((c) => c.listNode === listNode);
  if (
    boxes?.length !== 1 ||
    cell?.paragraphs.length !== 1 ||
    cell.paragraphs[0] !== p.paragraph ||
    boxes[0].pageClip ||
    boxes[0].transform
  )
    return null;
  const box = boxes[0];
  const margins = cell.sourceMargin?.has_margin
    ? sourceTableCellInsetUnits(table, cell)
    : table.sourceGeometry?.in_margin;
  return { box, width: box.width, height: box.height, margins, page: box.pageOrdinal };
}

const near = (a, b) => Math.abs(a - b) < 1e-8;

// The first row owns one rule in the gutter. Its endpoints use the inner
// text area, not the heights of the glyphs on either side.
function project(content, layout, p, lines, source, current) {
  const col = declaration(content, p, source, current);
  if (!col || !(col.gap > 0) || p.clipped || pageParagraphCoverage([p], lines).state !== 'complete')
    return null;
  const frame = frameFor(content, layout, p);
  if (
    !frame ||
    frame.margins?.length !== 4 ||
    !frame.margins.every((v) => Number.isSafeInteger(v) && v >= 0)
  )
    return null;
  const { box, width, height, transform, page } = frame;
  const [l, r, t, b] = frame.margins.map(px);
  const body = { x: l, y: t, width: width - l - r, height: height - t - b };
  const columns = columnReferenceBoxes(body, col);
  if (columns.state !== 'placed') return null;
  let first, second;
  for (const line of lines) {
    const i = p.tableCell ? line.cellColumnOrdinal : line.columnOrdinal;
    const area = columns.boxes[i];
    if (
      !area ||
      !Number.isInteger(i) ||
      !Number.isFinite(line.y) ||
      !(rowVisualHeight(line) > 0) ||
      line.pageOrdinal !== page ||
      line.pageClip ||
      line.pageArea ||
      line.listNode !== (p.tableCell ?? p.drawingText).listNode ||
      (p.tableCell
        ? line.tableNode !== p.tableCell.tableNode
        : line.drawingNode !== p.drawingText.drawingNode) ||
      (transform
        ? line.transform?.length !== 6 || !transform.every((v, i) => line.transform[i] === v)
        : line.transform !== undefined) ||
      !near(line.width, area.width) ||
      !near(line.x, (transform ? 0 : box.x) + area.x) ||
      line.y < (transform ? 0 : box.y) + t - 1e-8 ||
      line.y + rowVisualHeight(line) > (transform ? 0 : box.y) + height - b + 1e-8
    )
      return null;
    if (i === 0 && line.startUnit === 0) first = line;
    if (i === 1) second = true;
  }
  if (!first || !second) return null;
  const sy = transform?.[3] ?? 1;
  const x = box.x + l + body.width / 2,
    y = box.y + t * sy,
    bottom = box.y + (height - b) * sy;
  if (![x, y, bottom].every(Number.isFinite) || bottom <= y || bottom > box.y + box.height + 1e-8)
    return null;
  return {
    first,
    page,
    x,
    y,
    bottom,
    lines,
    box,
    part: 'column-separator:' + p.section + ':' + p.paragraph,
  };
}

export function ownedColumnSeparators(content, layout) {
  const result = new Map();
  if (
    !layout.rows?.some(
      (r) => r.cellColumnOrdinal === 1 || (r.drawingNode !== undefined && r.columnOrdinal === 1),
    )
  )
    return result;
  const declared = declaredRules(content);
  if (!declared.size) return result;
  const current = new Map((content.currentParagraphFlows ?? []).map((f) => [key(f), f]));
  const groups = new Map();
  for (const row of layout.rows) {
    if (row.cellColumnOrdinal === undefined && row.drawingNode === undefined) continue;
    const k = key(row);
    if (!declared.has(k)) continue;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(row);
  }
  for (const p of content.paragraphs ?? []) {
    if (!p.tableCell && !p.drawingText) continue;
    const lines = groups.get(p.section + ':' + p.paragraph);
    if (!lines?.some((r) => r.cellColumnOrdinal === 1 || r.columnOrdinal === 1)) continue;
    const rule = project(content, layout, p, lines, declared.get(key(p)), current);
    if (rule) result.set(rule.first, rule);
  }
  return result;
}

export function paintColumnSeparator(ctx, rule, scrollTop) {
  ctx.save();
  try {
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = columnSeparatorWidth;
    ctx.lineCap = 'butt';
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.moveTo(rule.x, rule.y - scrollTop);
    ctx.lineTo(rule.x, rule.bottom - scrollTop);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

// For export, every declared rule in an owned two-column region must
// resolve to one row on its sheet. Canvas reports that row after stroke().
export function printColumnSeparatorParts(content, layout, pages, rules) {
  const declared = declaredRules(content);
  if (!declared.size && !rules.size) return { parts: [], cellRows: new Map() };
  const pending = new Set(
    (content.paragraphs ?? [])
      .filter((p) => (p.drawingText || p.tableCell) && declared.has(key(p)))
      .map(key),
  );
  const rows = new Set(layout.rows);
  const parts = [],
    cellRows = new Map();
  for (const [row, rule] of rules) {
    const sheet = pages[rule.page];
    if (
      rule.first !== row ||
      rule.part !== 'column-separator:' + key(row) ||
      ![rule.x, rule.y, rule.bottom].every(Number.isFinite) ||
      rule.y >= rule.bottom ||
      !sheet ||
      row.pageOrdinal !== rule.page ||
      sheet.section !== row.section ||
      !rows.has(row) ||
      !pending.delete(row.section + ':' + row.paragraph) ||
      rule.x - columnSeparatorWidth / 2 < sheet.x ||
      rule.x + columnSeparatorWidth / 2 > sheet.x + sheet.width ||
      rule.y < sheet.y ||
      rule.bottom > sheet.y + sheet.height
    )
      throw Error('PrintColumnSeparatorUnverified');
    if (row.cellColumnOrdinal !== undefined) {
      const { box, x } = rule;
      for (const line of rule.lines) {
        const left = line.cellColumnOrdinal === 0 ? box.x : x + columnSeparatorWidth / 2;
        const right =
          line.cellColumnOrdinal === 0 ? x - columnSeparatorWidth / 2 : box.x + box.width;
        cellRows.set(line, { key: rule.part, frame: { ...box, x: left, width: right - left } });
      }
    }
    parts.push(rule.part);
  }
  if (pending.size) throw Error('PrintColumnSeparatorUnverified');
  return { parts, cellRows };
}
