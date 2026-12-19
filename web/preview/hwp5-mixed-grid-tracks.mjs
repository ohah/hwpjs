import { hwp5LineSpacing } from './hwp5-line-spacing.mjs';
import { hwp5TableGeometry, hwp5TablePagination } from './hwp5-table-geometry.mjs';
import { sourceTableColumns } from './table-source-columns.mjs';

const same = (a, b) => Array.isArray(a) && a.length === b.length && b.every((v, i) => a[i] === v);
const positive = (n) => Number.isSafeInteger(n) && n > 0 && n <= 0x7fffffff;
const fields = (value, expected) =>
  Object.entries(expected).every(([k, v]) =>
    Array.isArray(v)
      ? same(value?.[k], v)
      : v && typeof v === 'object'
        ? fields(value?.[k], v)
        : value?.[k] === v,
  );

function sourceMatches(table, child) {
  const { layoutSource: s, anchorSource: a, tableNode: id } = table;
  const flags = child
    ? s.table_flags === 0x04000006 && s.object_flags === 0x182a2311
    : (s.table_flags === 0x06000004 && s.object_flags === 0x082a2211) ||
      (s.table_flags === 0x06000006 && s.object_flags === 0x182a2311);
  const allow = { allowOpaqueTableFlags: !child };
  return (
    flags &&
    positive(id) &&
    positive(table.rows) &&
    positive(table.columns) &&
    table.rows * table.columns <= 100000 &&
    table.cells.length <= table.rows * table.columns &&
    table.section === 0 &&
    table.partial === false &&
    !table.sourceCaption &&
    table.captionParagraphs.length === 0 &&
    table.anchorUnit === 0 &&
    s.table_record_node === id &&
    s.table_node === id - 1 &&
    s.object_extra_u16 == null &&
    s.single_zone_border_fill_id == null &&
    a.control_node === s.table_node &&
    a.table_record_node === id &&
    a.paragraph === table.hostParagraph &&
    a.source_unit === 0 &&
    a.current_unit === 0 &&
    s.offset_x === 0 &&
    s.offset_y === 0 &&
    s.cell_spacing === 0 &&
    s.zone_count === 0 &&
    s.object_extra_bytes === 0 &&
    s.table_extra_bytes === 0 &&
    s.prevent_page_break === 0 &&
    s.description_bytes === 0 &&
    s.rows === table.rows &&
    s.columns === table.columns &&
    s.outer_margins.every((v) => v >= 0) &&
    s.inner_margins.every((v) => v >= 0) &&
    fields(table.sourceGeometry, hwp5TableGeometry(s, allow)) &&
    fields(table.pagination, hwp5TablePagination(s, allow))
  );
}

function cellSource(c, t) {
  const s = c.layoutSource,
    attr = s.attributes;
  // Only the observed horizontal, unprotected LIST variants. Decode the
  // margin and vertical-alignment bits independently of the projections.
  const allowed = [
    0, 0x20, 0x10000, 0x10020, 0x1000020, 0x1010020, 0x4000020, 0x4000040, 0x4010000, 0x4010020,
    0x5000020, 0x5010000,
  ];
  return (
    s.table_record_node === t.tableNode &&
    s.list_node === c.listNode &&
    allowed.includes(attr) &&
    s.unknown === 0 &&
    s.extra_bytes === 13 &&
    s.header === false &&
    s.protected === false &&
    s.editable === false &&
    s.vertical_alignment === ((attr >> 5) & 3) &&
    c.sourceVerticalAlignment === s.vertical_alignment &&
    s.text_direction === 0 &&
    s.line_wrap === 0 &&
    c.sourceTextDirection === 0 &&
    c.sourceLineWrap === 0 &&
    s.has_margin === Boolean(attr & 0x10000) &&
    c.sourceMargin.has_margin === s.has_margin &&
    c.sourceMargin.header === false &&
    s.margins.length === 4 &&
    s.margins.every((v) => Number.isInteger(v) && v >= 0 && v <= 32767) &&
    same(c.sourceMargin.margin, s.margins)
  );
}

// In the two-track case the nominal CTRL includes text continuations,
// while measured flow keeps both LIST heights. The Reader does not expose
// PARA_LINE_SEG. Check compatibility with the three extra 10pt advances
// observed in the source and independently verify every placed line. Never
// stretch a track to the nominal height or infer a particular line break.
function nominalEnvelope(table, heights, children, index) {
  if (table.columns !== 1 || heights.length !== 2 || children.length !== 1) return false;
  const cell = table.cells.find((c) => c.row === 1),
    child = children[0];
  const { height, inner_margins: insets } = table.layoutSource;
  const continuation = hwp5LineSpacing(0, 145, 1000).advance;
  const excess = height - heights[0] - heights[1];
  if (
    cell.layoutSource.has_margin ||
    child.parentListNode !== cell.listNode ||
    insets[2] !== 141 ||
    insets[3] !== 141 ||
    excess <= 0 ||
    excess >= 2 * continuation
  )
    return false;
  let y = 0,
    possibleContinuations = 0;
  for (const id of cell.paragraphs) {
    const p = index.paragraphs.get(id),
      shape = p.paragraphShape;
    if (
      shape.spacingFormat !== 'hwp5' ||
      shape.legacySpacingKind !== 0 ||
      shape.modernSpacing.attributes !== 0 ||
      shape.modernSpacing.value !== shape.legacySpacing ||
      !Number.isInteger(shape.before) ||
      !Number.isInteger(shape.after)
    )
      return false;
    let basis = 0;
    for (const range of p.characterRanges)
      basis = Math.max(basis, index.fonts.get(range.charShapeId));
    if (!positive(basis)) return false;
    const s = child.layoutSource;
    const ink =
      id === child.hostParagraph ? s.height + s.outer_margins[2] + s.outer_margins[3] : basis;
    y += shape.before / 2;
    if (id === cell.paragraphs.at(-1))
      return (
        p.text === '' &&
        ink === 1300 &&
        possibleContinuations >= 3 &&
        heights[0] + insets[2] + y + 3 * continuation + ink + insets[3] === height
      );
    if (basis === 1000 && shape.legacySpacing === 145 && p.text.length > 1) possibleContinuations++;
    y +=
      hwp5LineSpacing(0, shape.legacySpacing, ink, { basisHeight: basis }).advance +
      shape.after / 2;
  }
  return false;
}

// The only measured growth supported here is one full-width, two-line
// cell. A smaller arbitrary minimum would be indistinguishable after growth,
// so retain the observed 1565 minimum and verify both line extents at output.
function expandedHeight(c, t, index) {
  if (
    c.height !== 1565 ||
    c.columnSpan !== t.columns ||
    c.rowSpan !== 1 ||
    c.paragraphs.length !== 2 ||
    c.layoutSource.has_margin
  )
    return null;
  const [empty, last] = c.paragraphs.map((id) => index.paragraphs.get(id));
  if (
    empty.text !== '' ||
    !last.text ||
    empty.characterRanges.length !== 1 ||
    last.characterRanges.length !== 1 ||
    index.fonts.get(empty.characterRanges[0].charShapeId) !== 600 ||
    index.fonts.get(last.characterRanges[0].charShapeId) !== 1000
  )
    return null;
  const [, , top, bottom] = t.layoutSource.inner_margins;
  return top === 141 && bottom === 141 ? top + 600 + 1000 + bottom : null;
}

export function mixedGridTracks(table, children, index) {
  if (!sourceMatches(table, table.parentTableNode != null)) return null;
  const { rows, columns, cells, layoutSource: s } = table;
  const horizontal = sourceTableColumns(table);
  if (horizontal.state !== 'resolved' || horizontal.width !== s.width) return null;
  const xs = horizontal.positions;
  const slots = new Uint8Array(rows * columns),
    heights = Array(rows).fill(0);
  let prior = table.tableNode,
    expanded = null;
  for (const c of cells) {
    const { row, column, rowSpan, columnSpan, width, height, listNode } = c;
    if (
      !cellSource(c, table) ||
      !Number.isSafeInteger(row) ||
      row < 0 ||
      !positive(rowSpan) ||
      row + rowSpan > rows ||
      !positive(width) ||
      !positive(height) ||
      width !== xs[column + columnSpan] - xs[column] ||
      !positive(listNode) ||
      listNode <= prior ||
      !c.paragraphs.length
    )
      return null;
    prior = listNode;
    for (let i = row; i < row + rowSpan; i++)
      for (let j = column; j < column + columnSpan; j++) if (slots[i * columns + j]++) return null;
    if (rowSpan === 1) {
      if (heights[row] && heights[row] !== height) return null;
      heights[row] = height;
      const grown = expandedHeight(c, table, index);
      if (grown !== null) {
        if (expanded || table.parentTableNode != null) return null;
        expanded = c;
        heights[row] = grown;
      }
    }
  }
  if (slots.includes(0) || heights.includes(0)) return null;
  const ys = [0];
  for (const h of heights) ys.push(ys.at(-1) + h);
  for (const c of cells)
    if (c !== expanded && c.height !== ys[c.row + c.rowSpan] - ys[c.row]) return null;
  if (
    ys.at(-1) !== s.height &&
    (expanded || table.parentTableNode != null || !nominalEnvelope(table, heights, children, index))
  )
    return null;
  return { xs, ys, width: s.width, height: ys.at(-1), expanded };
}
