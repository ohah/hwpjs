import { tableCellOwnerLookup } from './table-cell-owner-index.mjs';
import { hwp5TablePagination } from './hwp5-table-geometry.mjs';
import { hwp5PageArea } from './hwp5-page-area-content.mjs';
import { validateHwp5OwnedColumnBreak } from './hwp5-owned-column-break.mjs';
// Keep both source rows. Only adjacent, identical, plain single-column
// declarations in the same body paragraph share a layout context.
export function repeatedBodyColumn(first, next, owner) {
  const plain = (d) =>
    d.flags === 0x1004 &&
    d.count === 1 &&
    d.kind === 0 &&
    d.direction === 0 &&
    d.same_width === true &&
    d.spacing === 0 &&
    Array.isArray(d.columns) &&
    !d.columns.length &&
    d.line_type === 0 &&
    d.line_width === 0 &&
    d.extra_bytes === 0;
  return (
    owner?.generated === false &&
    owner.top_level === true &&
    first.current_paragraph === next.current_paragraph &&
    first.paragraph_node === owner.source_node &&
    next.paragraph_node === owner.source_node &&
    Number.isSafeInteger(first.source_node) &&
    first.source_node > owner.source_node &&
    next.source_node === first.source_node + 1 &&
    Number.isSafeInteger(first.current_unit) &&
    first.current_unit >= 0 &&
    next.current_unit === first.current_unit + 8 &&
    first.color === next.color &&
    plain(first) &&
    plain(next)
  );
}

/** Derive common column contexts from current HWP5 provenance and display bounds. */
export function hwp5ColumnContext(source) {
  if (
    !source ||
    source.kind !== 0 ||
    ![0, 1].includes(source.direction) ||
    source.extra_bytes !== 0 ||
    (source.flags & ~0x1fff) !== 0
  )
    throw new Error('UnsupportedHwp5ColumnLayout');
  const same = source.count === 1 || source.same_width;
  if (same && (!Number.isInteger(source.spacing) || source.spacing < 0))
    throw new Error('UnsupportedHwp5ColumnGap');
  return {
    ambiguous: false,
    count: source.count,
    same_size: same,
    kind: 'newspaper',
    direction: source.direction === 0 ? 'left' : 'right',
    gap: same ? source.spacing : null,
    sizes: source.columns.map((row) => ({ ...row })),
  };
}
// A leading one-column declaration belongs to this page-area list. It
// occupies one display unit and does not change the body's column context.
function plainPageAreaColumn(source, declaration, paragraph) {
  return (
    (source.break_flags === 2 ||
      // An exported header or footer can declare the column without starting a new one.
      // Require the native paragraph, its list and the following control in that case.
      (source.break_flags === 0 &&
        source.generated === false &&
        source.top_level === false &&
        [source.parent_node, source.list_node, source.source_node, declaration?.source_node].every(
          (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff,
        ) &&
        source.parent_node < source.list_node &&
        source.list_node < source.source_node &&
        source.source_node === declaration.paragraph_node &&
        source.source_node < declaration.source_node)) &&
    declaration?.current_unit === 0 &&
    declaration.display_unit === 0 &&
    declaration.display_end === 1 &&
    paragraph.text?.[0] === '\ufffc' &&
    declaration.flags === 0x1004 &&
    declaration.kind === 0 &&
    declaration.direction === 0 &&
    declaration.count === 1 &&
    declaration.same_width === true &&
    declaration.spacing === 0 &&
    Array.isArray(declaration.columns) &&
    declaration.columns.length === 0 &&
    declaration.line_type === 0 &&
    declaration.line_width === 0 &&
    declaration.extra_bytes === 0
  );
}
const bodyFlow = (source, start, end, changes) => ({
  ...source,
  host: 'body',
  column_start_declaration: start,
  column_declaration: end,
  column_changes: changes,
  single_column: start.count === 1 && end.count === 1,
});
export function projectHwp5ColumnFlow(
  content,
  { tableCells = false, pageAreas = false, notes = false, captions = false, drawings = false } = {},
) {
  if (content.limited || content.flowSourceErrors?.length || content.columnDisplayErrors?.length)
    throw new Error('IncompleteHwp5ColumnFlow');
  const paragraphs = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row]),
  );
  const declarations = new Map();
  for (const source of content.columnDisplaySources ?? []) {
    const key = `${source.section}:${source.current_paragraph}`;
    const first = declarations.get(key);
    if (first) {
      const paragraph = paragraphs.get(key);
      const owner = content.currentParagraphFlows?.find(
        (flow) => flow.section === source.section && flow.paragraph === source.current_paragraph,
      );
      if (
        repeatedBodyColumn(first, source, owner) &&
        first.display_end === source.display_unit &&
        [first, source].every(
          (d) =>
            d.display_end === d.display_unit + 1 &&
            paragraph?.text?.[d.display_unit] === '\ufffc' &&
            paragraph.structuralAnchors?.some(
              (a) =>
                a.kind === 'column' &&
                a.control_node === d.source_node &&
                a.unit === d.display_unit &&
                a.current_unit === d.current_unit,
            ),
        )
      )
        continue;
      throw new Error('AmbiguousHwp5ColumnFlow');
    }
    declarations.set(key, source);
  }
  const cellOwner = tableCellOwnerLookup({ firstListOnly: true });
  const effective = new Map(),
    rows = [];
  for (const source of content.currentParagraphFlows ?? []) {
    const key = `${source.section}:${source.paragraph}`,
      paragraph = paragraphs.get(key);
    if (!paragraph || paragraph.clipped || source.break_flags & ~15)
      throw new Error('UnsupportedHwp5ParagraphFlow');
    const declaration = declarations.get(key);
    if (source.top_level !== true) {
      if (drawings && source.host === 'drawing') {
        if (content.hwp5DrawingBodyErrors?.length) throw new Error('IncompleteHwp5DrawingBodies');
        const bodies = (content.hwp5DrawingBodies ?? []).filter(
          (row) =>
            row.section === source.section &&
            row.ownerNode === source.parent_node &&
            row.listNode === source.list_node &&
            row.paragraphs.includes(source.paragraph),
        );
        if (bodies.length !== 1) throw new Error('MissingHwp5DrawingFlowSource');
        const body = bodies[0];
        const scope = `${source.section}:drawing:${source.list_node}`;
        let column = effective.get(scope) ?? null;
        if (declaration) {
          if (body.kind !== 'body' || declaration.display_unit !== 0)
            throw new Error('UnsupportedHwp5DrawingColumnPosition');
          column = hwp5ColumnContext(declaration);
          effective.set(scope, column);
        }
        validateHwp5OwnedColumnBreak(source.break_flags, declaration, 'drawing');
        rows.push({
          ...source,
          drawing_context: {
            kind: body.kind,
            owner_node: body.ownerNode,
            list_node: body.listNode,
          },
          column_start_declaration: column,
          column_declaration: column,
          column_changes: [],
          single_column: column === null || column.count === 1,
        });
        continue;
      }
      if (captions && source.host === 'table_caption') {
        if (content.hwp5CaptionErrors?.length || content.hwp5CaptionGeometryErrors?.length)
          throw new Error('IncompleteHwp5CaptionSources');
        const owner = paragraph.tableCaption;
        const caption = content.hwp5Captions?.find(
          (row) =>
            row.section === source.section &&
            row.controlNode === source.parent_node &&
            row.listNode === source.list_node &&
            row.paragraphs.includes(source.paragraph),
        );
        if (
          !owner ||
          !caption ||
          owner.tableNode !== caption.tableNode ||
          owner.listNode !== caption.listNode
        )
          throw new Error('MissingHwp5CaptionSource');
        if (declaration || source.break_flags !== 0) throw new Error('UnsupportedHwp5CaptionFlow');
        rows.push({ ...source, column_declaration: null, column_changes: [], single_column: true });
        continue;
      }
      if (notes && ['footnote', 'endnote'].includes(source.host)) {
        if (content.hwp5NoteErrors?.length) throw new Error('IncompleteHwp5NoteSources');
        const note = content.hwp5Notes?.find(
          (row) =>
            row.section === source.section &&
            row.kind === source.host &&
            row.listNode === source.list_node &&
            row.controlNode === source.parent_node &&
            row.paragraphs.includes(source.paragraph),
        );
        if (!note) throw new Error('MissingHwp5NoteSource');
        if (declaration || source.break_flags !== 0) throw new Error('UnsupportedHwp5NoteFlow');
        rows.push({
          ...source,
          note_context: { note_node: note.controlNode, list_node: note.listNode, kind: note.kind },
          column_declaration: null,
          column_changes: [],
          single_column: true,
        });
        continue;
      }
      if (pageAreas && ['header', 'footer'].includes(source.host)) {
        if (content.pageAreaSourceErrors?.length) throw new Error('IncompleteHwp5PageAreaSources');
        const area = content.pageAreaSources?.find(
          (row) =>
            row.section === source.section &&
            row.kind === source.host &&
            row.list_node === source.list_node &&
            row.owner_node === source.parent_node,
        );
        if (!area) throw new Error('MissingHwp5PageAreaSource');
        if (
          (declaration || source.break_flags !== 0) &&
          !plainPageAreaColumn(source, declaration, paragraph)
        )
          throw new Error('UnsupportedHwp5PageAreaFlow');
        rows.push({
          ...source,
          page_area: hwp5PageArea(area),
          column_declaration: null,
          column_changes: [],
          single_column: true,
        });
        continue;
      }
      if (
        !tableCells ||
        source.host !== 'table_cell' ||
        source.list_node !== paragraph.tableCell?.listNode
      )
        throw new Error('UnsupportedHwp5ParagraphFlow');
      const table = content.tables?.find(
        (row) => row.section === source.section && row.tableNode === paragraph.tableCell.tableNode,
      );
      const cell = cellOwner(table, source.list_node, source.paragraph);
      if (!cell?.layoutSource) throw new Error('MissingHwp5CellFlowSource');
      const scope = `${source.section}:cell:${source.list_node}`;
      let column = effective.get(scope) ?? null;
      if (declaration) {
        if (declaration.display_unit !== 0) throw new Error('UnsupportedHwp5CellColumnPosition');
        column = hwp5ColumnContext(declaration);
        effective.set(scope, column);
      }
      let pagination = table.pagination;
      if (table.layoutSource) {
        const prefix = hwp5TablePagination(table.layoutSource, { allowOpaqueTableFlags: true });
        if (pagination && pagination.page_break !== prefix.page_break)
          throw new Error('ConflictingHwp5TablePaginationSource');
        pagination = prefix;
      }
      validateHwp5OwnedColumnBreak(source.break_flags, declaration, 'table_cell', {
        // A cell paragraph can retain a page break even when its parent
        // table cannot split. Only the 'cell' policy consumes it as a cut.
        allowCellPageBreak:
          pagination?.page_break === 'cell' ||
          (pagination?.page_break === 'none' &&
            source.break_flags === 4 &&
            source.page_break === true &&
            table.layoutSource?.table_node === source.parent_node &&
            table.layoutSource?.table_record_node === table.tableNode &&
            cell.layoutSource.table_record_node === table.tableNode &&
            cell.layoutSource.list_node === source.list_node),
      });
      rows.push({
        ...source,
        column_start_declaration: column,
        column_declaration: column,
        column_changes: [],
        single_column: column === null || column.count === 1,
      });
      continue;
    }
    let previous = effective.get(source.section);
    const changes = [];
    if (declaration) {
      const column = hwp5ColumnContext(declaration),
        unit = declaration.display_unit;
      if (
        !Number.isInteger(unit) ||
        unit < 0 ||
        unit >= paragraph.text.length ||
        paragraph.text[unit] !== '\ufffc'
      )
        throw new Error('InvalidHwp5ColumnPosition');
      if (!previous) {
        // 초기 원본 소유 문단의 cold는 입력으로 이동해도 구역 시작 문맥을 소유합니다.
        // 생성 문단/소유권 미확인 입력에는 이 복원을 적용하지 않습니다.
        const verifiedInitialOwner =
          source.generated === false &&
          Number.isInteger(source.source_node) &&
          source.source_node === declaration.paragraph_node &&
          !(content.currentParagraphFlows ?? []).some(
            (row) =>
              row.section === source.section &&
              row.top_level === true &&
              row.paragraph < source.paragraph,
          );
        if (!/^\ufffc*$/.test(paragraph.text.slice(0, unit)) && !verifiedInitialOwner)
          throw new Error('MissingInitialHwp5ColumnContext');
        previous = column;
        // Only the marks of the section stand before it: the text begins in this column.
        if (unit > 0) {
          effective.set(source.section, column);
          rows.push(bodyFlow(source, column, column, []));
          continue;
        }
      }
      changes.push({ unit, declaration: column });
      effective.set(source.section, column);
    }
    if (!previous) throw new Error('MissingInitialHwp5ColumnContext');
    if (source.multicolumn_break && !declaration) throw new Error('MissingHwp5ColumnDeclaration');
    const current = effective.get(source.section) ?? previous;
    rows.push(bodyFlow(source, previous, current, changes));
  }
  if (
    rows.length !== content.paragraphs.length ||
    [...declarations.keys()].some((key) => !paragraphs.has(key))
  )
    throw new Error('IncompleteHwp5ColumnFlow');
  return rows;
}
