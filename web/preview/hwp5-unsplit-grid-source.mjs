import { hwp5TableFlags } from './hwp5-table-flags.mjs';
import { hwp5TableGeometry, hwp5TablePagination } from './hwp5-table-geometry.mjs';
import { hwp5SectionExtensionSupported } from './hwp5-section-extension-policy.mjs';
import { validateNestedTableOwnership } from './nested-table-ownership.mjs';
import { isSingleInlineTableHost } from './single-inline-table-host.mjs';
import { sourceTableColumns } from './table-source-columns.mjs';

// Compare the whole opaque word. The paired originals corroborate the
// two local shapes. The remaining TABLE bits have no general interpretation.
const MERGED = 0x0e050b4c;
const INSET = 0x0e07ff1c;
const zero = [0, 0, 0, 0];
const uint = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
const four = (a, v) => Array.isArray(a) && a.length === 4 && zero.every((_, i) => a[i] === v);

export function matchesFields(value, expected) {
  if (expected === null || typeof expected !== 'object') return value === expected;
  return (
    value != null &&
    Array.isArray(value) === Array.isArray(expected) &&
    (!Array.isArray(expected) || value.length === expected.length) &&
    Object.keys(value).length === Object.keys(expected).length &&
    Object.entries(expected).every(
      ([k, v]) => Object.hasOwn(value, k) && matchesFields(value[k], v),
    )
  );
}

function current(index, ordinal, node, table, cell) {
  const p = index.ps.get(ordinal),
    f = index.flows.get(ordinal),
    ref = p.currentReference;
  const shape = p.paragraphShape;
  if (
    !uint(ordinal) ||
    !uint(node) ||
    f.source_node !== node ||
    f.template_node !== node ||
    f.section !== 0 ||
    f.generated !== false ||
    f.host !== (cell ? 'table_cell' : 'body') ||
    f.parent_node !== (table?.layoutSource.table_node ?? null) ||
    f.list_node !== (cell?.listNode ?? null) ||
    f.top_level !== !cell ||
    f.break_flags !== 0 ||
    f.page_break !== false ||
    f.column_break !== false ||
    f.section_break !== false ||
    f.multicolumn_break !== false ||
    f.memo_node !== null ||
    ref.kind !== 'original' ||
    ref.row !== 0 ||
    ref.column !== 0 ||
    ref.section !== 0 ||
    ref.id !== String(node) ||
    ref.scope !== index.scope ||
    ref.epoch !== index.epoch ||
    p.section !== 0 ||
    p.clipped ||
    p.equations.length ||
    p.automaticNumbers.length ||
    p.structuralAnchors?.length ||
    p.textSourcePolicyError ||
    p.tableCaption ||
    p.drawingText ||
    p.drawingCaption ||
    shape.id !== p.paraShapeId ||
    shape.spacingFormat !== 'hwp5' ||
    shape.page_break_before ||
    shape.legacySpacingKind !== 0 ||
    shape.modernSpacing.attributes !== 0 ||
    shape.legacySpacing !== shape.modernSpacing.value ||
    !uint(shape.legacySpacing) ||
    !uint(shape.before) ||
    shape.after !== 0 ||
    ![shape.left, shape.right, shape.indent].every(Number.isInteger)
  )
    return false;
  if (!cell) return !p.tableCell && p.selectionOwner === 'section:0:body';
  const { row, column, rowSpan, columnSpan } = cell;
  return (
    !p.sourceOffsets &&
    p.selectionOwner === null &&
    p.pageControls.length === 0 &&
    p.text.length > 0 &&
    !p.text.includes('\ufffc') &&
    matchesFields(p.tableCell, {
      tableNode: table.tableNode,
      listNode: cell.listNode,
      row,
      column,
      rowSpan,
      columnSpan,
    })
  );
}

function sourceMatches(t, index, inset) {
  const { layoutSource: s, tableNode: id, hostParagraph: host } = t;
  const p = index.ps.get(host),
    shape = p.paragraphShape;
  const margin = inset ? 140 : 0;
  const allow = { allowOpaqueTableFlags: true };
  if (
    t.section !== 0 ||
    t.partial !== false ||
    t.parentTableNode !== null ||
    t.parentListNode !== null ||
    t.sourceCaption ||
    t.captionParagraphs.length ||
    t.anchorUnit !== 0 ||
    !current(index, host, s.table_node - 4) ||
    p.text !== '\ufffc' ||
    !isSingleInlineTableHost(p, t) ||
    p.pageControls.length ||
    !matchesFields(p.sourceOffsets, [
      { at: 0, source: 0 },
      { at: 1, source: 8 },
    ]) ||
    !matchesFields(t.anchorSource, {
      table_record_node: id,
      control_node: id - 1,
      paragraph: host,
      source_unit: 0,
      current_unit: 0,
    }) ||
    shape.alignment !== 3 ||
    shape.left !== 0 ||
    shape.right !== 0 ||
    shape.indent !== 0 ||
    shape.before !== 0 ||
    shape.legacySpacing !== 170 ||
    s.table_record_node !== id ||
    s.table_node !== id - 1 ||
    s.object_flags !== 0x082a0211 ||
    s.rows !== t.rows ||
    s.columns !== t.columns ||
    !s.instance_id ||
    s.z_order !== (inset ? 3 : 0) ||
    s.offset_x !== -margin ||
    s.offset_y !== -margin ||
    !four(s.outer_margins, margin) ||
    !four(s.inner_margins, margin) ||
    s.prevent_page_break !== 0 ||
    s.description_bytes !== 0 ||
    s.table_extra_bytes !== 0 ||
    s.object_extra_bytes !== 0 ||
    s.object_extra_u16 !== null ||
    s.border_fill_id !== 0 ||
    s.cell_spacing !== 0 ||
    s.zone_count !== 0 ||
    s.single_zone_border_fill_id !== null ||
    !matchesFields(t.sourceGeometry, hwp5TableGeometry(s, allow)) ||
    !matchesFields(t.pagination, hwp5TablePagination(s, allow))
  )
    return null;

  // A three-column merge closes the first row. Every lower row must
  // actually recover the same four column edges, without guessed widths.
  if (t.rows !== (inset ? 1 : 3) || t.columns !== (inset ? 1 : 4)) return null;
  const cols = sourceTableColumns(t);
  if (cols.state !== 'resolved' || cols.width !== s.width) return null;
  let row = 0,
    column = 0,
    node = id + 1,
    ordinal = host + 1;
  const ys = [0];
  for (const c of t.cells) {
    const a = c.layoutSource,
      span = !inset && row === 0 && column === 1 ? t.columns - 1 : 1;
    const attributes = inset ? 0x05000020 : row ? 0x01000020 : column ? 0x20 : 0x04000020;
    if (
      row >= t.rows ||
      c.row !== row ||
      c.column !== column ||
      c.columnSpan !== span ||
      c.rowSpan !== 1 ||
      c.width !== cols.positions[column + span] - cols.positions[column] ||
      !uint(c.height) ||
      !c.height ||
      c.listNode !== node ||
      a.list_node !== node ||
      a.table_record_node !== id ||
      a.attributes !== attributes ||
      a.unknown !== 0 ||
      a.extra_bytes !== 13 ||
      a.vertical_alignment !== 1 ||
      a.text_direction !== 0 ||
      a.line_wrap !== 0 ||
      a.protected !== false ||
      a.editable !== false ||
      a.header !== false ||
      a.has_margin !== false ||
      !four(a.margins, 0) ||
      !uint(a.border_fill_id) ||
      !a.border_fill_id ||
      !index.borders.has(a.border_fill_id) ||
      c.sourceVerticalAlignment !== 1 ||
      c.sourceTextDirection !== 0 ||
      c.sourceLineWrap !== 0 ||
      !matchesFields(c.sourceMargin, { has_margin: false, margin: zero, header: false }) ||
      !c.paragraphs.length ||
      (!inset && c.paragraphs.length !== 1)
    )
      return null;
    if (!column) ys.push(ys[row] + c.height);
    if (ys[row + 1] - ys[row] !== c.height) return null;
    // Each direct LIST is followed by complete plain paragraphs
    // (HEADER/TEXT/CHAR_SHAPE/LINE_SEG) up to the next LIST or body.
    node++;
    for (const member of c.paragraphs) {
      if (member !== ordinal++ || !current(index, member, node, t, c)) return null;
      node += 4;
    }
    column += span;
    if (column === t.columns) {
      column = 0;
      row++;
    }
  }
  if (row !== t.rows || column || ys.at(-1) !== s.height || !current(index, ordinal, node))
    return null;
  return { table: t, host: p, xs: cols.positions, ys, after: index.ps.get(ordinal) };
}

const errors = [
  'tableGeometryErrors',
  'tableAnchorErrors',
  'tableBindingsErrors',
  'tablePlacementsErrors',
  'cellLayoutSourceErrors',
  'tableLayoutSourceErrors',
  'currentReferenceErrors',
  'flowSourceErrors',
  'pageSourceErrors',
  'sectionSourceErrors',
  'columnDisplayErrors',
  'structuralAnchorErrors',
  'pageControlSourceErrors',
];

export function unsplitGridSources(content, evidence) {
  const [section] = content.sectionSources;
  if (
    content.format !== 'hwp5' ||
    content.version !== '5.0.3.0' ||
    content.limited !== false ||
    content.sectionSources.length !== 1 ||
    section.fileVersion !== 0x05000300 ||
    section.section !== 0 ||
    section.flags !== 0 ||
    section.horizontal_grid !== 0 ||
    section.vertical_grid !== 0 ||
    section.extra_bytes !== 8 ||
    !hwp5SectionExtensionSupported(section) ||
    errors.some((k) => !Array.isArray(content[k]) || content[k].length) ||
    content.hwp5BorderFillSourceError ||
    !Array.isArray(evidence) ||
    evidence.length !== 2
  )
    return null;
  const selected = new Map(),
    hosts = new Set(),
    lists = new Set(),
    instances = new Set();
  for (const t of content.tables) {
    const s = t.layoutSource,
      flags = s.table_flags,
      unknown = hwp5TableFlags(flags).unknown_flags;
    if (t.section !== 0 || hosts.has(t.hostParagraph) || instances.has(s.instance_id)) return null;
    hosts.add(t.hostParagraph);
    instances.add(s.instance_id);
    for (const cell of t.cells) {
      if (lists.has(cell.listNode)) return null;
      lists.add(cell.listNode);
    }
    if (!unknown) continue;
    if (
      (flags !== MERGED && flags !== INSET) ||
      selected.has(flags) ||
      !evidence.some((e) =>
        matchesFields(e, {
          section: 0,
          tableNode: t.tableNode,
          rawTableFlags: flags,
          unknownTableFlags: unknown,
        }),
      )
    )
      return null;
    selected.set(flags, t);
  }
  if (selected.size !== 2) return null;
  const { paragraphs } = content;
  validateNestedTableOwnership(content);
  const ps = new Map(paragraphs.map((p) => [p.paragraph, p]));
  const flows = new Map(content.currentParagraphFlows.map((f) => [f.paragraph, f]));
  const borders = new Set(content.hwp5BorderFillSources.map((b) => b.id));
  const fonts = new Map(content.characterShapes.map((f) => [f.id, f.height]));
  if (
    ps.size !== paragraphs.length ||
    content.totalParagraphs !== paragraphs.length ||
    flows.size !== ps.size ||
    new Set(content.currentParagraphFlows.map((f) => f.source_node)).size !== flows.size ||
    flows.size !== content.currentParagraphFlows.length ||
    borders.size !== content.hwp5BorderFillSources.length ||
    fonts.size !== content.characterShapes.length
  )
    return null;
  const first = selected.get(MERGED),
    second = selected.get(INSET);
  const before = ps.get(first.hostParagraph - 1),
    { scope, epoch } = before.currentReference;
  if (
    typeof scope !== 'string' ||
    // The reader prefixes the session sequence when opened by a Worker.
    scope.length === 0 ||
    typeof epoch !== 'string' ||
    !/^\d+$/.test(epoch) ||
    before.section !== 0 ||
    before.selectionOwner !== 'section:0:body' ||
    before.tableCell ||
    before.clipped ||
    before.currentReference.kind !== 'original' ||
    before.currentReference.section !== 0 ||
    before.currentReference.id !== String(flows.get(before.paragraph).source_node)
  )
    return null;
  // The preceding line carries the one section and one column declaration.
  const lead = flows.get(before.paragraph);
  const [col] = content.columnSources;
  if (
    lead.section !== 0 ||
    lead.host !== 'body' ||
    lead.top_level !== true ||
    lead.generated !== false ||
    lead.source_node !== lead.template_node ||
    lead.break_flags !== 3 ||
    !lead.section_break ||
    !lead.multicolumn_break ||
    lead.page_break ||
    lead.column_break ||
    lead.parent_node !== null ||
    lead.list_node !== null ||
    col.current_unit !== 8 ||
    col.source_node <= section.source_node ||
    col.source_node >= flows.get(first.hostParagraph).source_node ||
    before.structuralAnchors?.length !== 2 ||
    before.structuralAnchors.some(
      (a, i) =>
        a.kind !== (i ? 'column' : 'section') ||
        a.paragraph !== before.paragraph ||
        a.unit !== i ||
        a.current_unit !== 8 * i ||
        a.source_unit !== 8 * i,
    ) ||
    before.structuralAnchors[0].control_node !== section.source_node ||
    before.structuralAnchors[1].control_node !== col.source_node ||
    !matchesFields(content.columnDisplaySources, [{ ...col, display_unit: 1, display_end: 2 }])
  )
    return null;
  const index = { ps, flows, borders, scope, epoch };
  const merged = sourceMatches(first, index, false),
    inset = sourceMatches(second, index, true);
  if (
    !merged ||
    !inset ||
    merged.after.paragraph + 1 !== second.hostParagraph ||
    !spacerMatches(merged.after, second, content, flows) ||
    content.tables.some(
      (t) =>
        t.parentTableNode === first.tableNode ||
        t.parentTableNode === second.tableNode ||
        (t !== first &&
          t !== second &&
          t.hostParagraph >= before.paragraph &&
          t.hostParagraph <= inset.after.paragraph),
    )
  )
    return null;
  return { merged, inset, before, ps, fonts };
}

function spacerMatches(p, second, content, flows) {
  const control = p.pageControls[0],
    header = flows.get(p.paragraph).source_node;
  return (
    p.text === '\ufffc' &&
    p.pageControls.length === 1 &&
    control.kind === 'position' &&
    control.section === 0 &&
    control.paragraph === p.paragraph &&
    control.source_unit === 0 &&
    control.current_unit === 0 &&
    control.unit === 0 &&
    control.control_node === header + 4 &&
    control.control_node + 1 === flows.get(second.hostParagraph).source_node &&
    matchesFields(content.pageControlSources, [control]) &&
    matchesFields(p.sourceOffsets, [
      { at: 0, source: 0 },
      { at: 1, source: 8 },
    ])
  );
}
