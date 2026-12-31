import { paragraphSpacePixels } from './paragraph-geometry.mjs';
import { isSingleInlineTableHost } from './single-inline-table-host.mjs';
import { structuralAnchorUnits } from './structural-anchor-units.mjs';
import { numberMarks } from './automatic-number-text.mjs';
import { paragraphCellOffset } from './paragraph-cell-offset-policy.mjs';
import { plainDocumentTextInkHeight } from './document-text-page-fit.mjs';
import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { shownRowHeight } from './page-row-extents.mjs';

/** Whether a table stands between the paragraphs and has the text go on below it. */
export function keepsTextBelow({ table, inline, paperFlow } = {}) {
  const source = table?.sourceGeometry;
  return (
    !inline &&
    !paperFlow &&
    source?.geometry?.treat_as_character === false &&
    source.text_wrap === 1 &&
    source.vertical_relative === 2
  );
}

/**
 * Text goes on right below a table that keeps it above and below. The space after its paragraph and
 * the space before the next one were used up above the table: 24 of 24 saved paragraphs start there.
 * A paragraph that turns the page is not below the table, and keeps its space.
 */
export function withoutSpaceBelowTables(sequence, entries, flows = []) {
  const turned = new Set(
    flows.filter((flow) => flow.page_break === true).map((flow) => flow.paragraph),
  );
  let below = false;
  return sequence.filter((row) => {
    if (row.tableIndex !== undefined) {
      below = keepsTextBelow(entries[row.tableIndex]);
      return true;
    }
    if (below && row.kind === 'gap' && !row.ownLine && !turned.has(row.paragraph)) return false;
    below = false;
    return true;
  });
}

// In a paragraph with just one inline table the space before the text is
// stored in its top inset, so filtering gap rows alone cannot remove it.
// Only adjust this layout's entries, keeping the table's own margin intact.
export function absorbInlineSpaceBelowTables(sequence, entries, flows) {
  let previous;
  for (const row of sequence) {
    const entry = entries[row.tableIndex];
    if (
      keepsTextBelow(previous) &&
      entry?.inline &&
      !entry.inlineFlow &&
      !entry.captionReservation &&
      entry.splitMode === 'whole' &&
      entry.host?.paragraphShape?.before > 0 &&
      entry.table.section === previous.table.section &&
      entry.table.hostParagraph > previous.table.hostParagraph &&
      isSingleInlineTableHost(entry.host, entry.table) &&
      !entry.host.paragraphShape.breakSettings?.page_break_before &&
      !flows.some(
        (f) => f.paragraph === entry.table.hostParagraph && (f.page_break || f.column_break),
      )
    ) {
      const insets = entry.outerInsets;
      const above = paragraphSpacePixels(entry.host.paragraphShape.before);
      if (insets?.top >= above) entry.outerInsets = { ...insets, top: insets.top - above };
    }
    previous = entry;
  }
}

// A table at the foot of the page or the paper leaves the lines of its paragraph where they are. It
// would push them to the next page if it came first.
export function pageFootTableFlow(entries, flow) {
  const source = entries?.length === 1 ? entries[0]?.table?.sourceGeometry : null;
  if (
    flow?.state !== 'measured' ||
    source?.geometry?.treat_as_character !== false ||
    source.text_wrap !== 1 ||
    ![0, 1].includes(source.vertical_relative) ||
    source.vertical_alignment !== 2
  )
    return flow;
  const isTable = (row) => row.tableIndex === entries[0].tableIndex;
  const [table, ...others] = flow.sequence.filter(isTable);
  if (!table || others.length) return flow;
  return { ...flow, sequence: [...flow.sequence.filter((row) => !isTable(row)), table] };
}

// The number of a note is a letter of the line. Any other object may stand in the way.
function marksAfter(paragraph, start) {
  const { numberMarks: numbers = [] } = numberMarks(paragraph, start, paragraph.text.length);
  for (let unit = start; unit < paragraph.text.length; unit++)
    if (paragraph.text[unit] === '\ufffc' && !numbers.includes(unit)) return true;
  return false;
}

// Opening section and column controls have display units but no line of
// their own. Keep those units in the selection and in the measured rows.
function leadingTable(paragraph, unit) {
  if (unit === 0) return true;
  const anchors = paragraph.structuralAnchors;
  if (
    unit !== 2 ||
    paragraph.paragraph !== 0 ||
    paragraph.paragraphShape.spacingFormat !== 'hwp5' ||
    paragraph.text[unit] !== '\ufffc' ||
    !Array.isArray(anchors) ||
    anchors.length !== 2 ||
    !anchors.some((a) => a?.kind === 'section') ||
    !anchors.some((a) => a?.kind === 'column')
  )
    return false;
  try {
    const units = structuralAnchorUnits(paragraph);
    return units.has(0) && units.has(1);
  } catch {
    return false;
  }
}

// How far below its paragraph a table begins, counted before the space above the paragraph.
export function tableTop(table) {
  const source = table?.sourceGeometry,
    offset = signedInt32(source?.geometry?.vertical_offset);
  return (
    paragraphCellOffset(table) ??
    (offset > 0 && source.vertical_relative === 2 && source.vertical_alignment === 0
      ? hwpUnitPixels(offset)
      : null)
  );
}

/**
 * Tables that stand in the lines of a paragraph go above a table that floats lower in it, when they
 * end before it begins: 3 of 3 saved paragraphs. `plan` is the measured order of the paragraph.
 */
export function inlineTablesAboveTable(paragraph, entries, plan) {
  if (
    plan?.state !== 'measured' ||
    !usesDocumentFontMetrics(paragraph.paragraphShape?.spacingFormat)
  )
    return plan;
  const floating = entries.filter(({ entry }) => !entry.inline);
  const at = plan.sequence.findIndex((row) => row.tableIndex !== undefined);
  const before = plan.sequence.slice(0, at),
    [lines, ...after] = plan.sequence.slice(at + 1);
  const [{ entry, tableIndex } = {}] = floating;
  const top = keepsTextBelow(entry) ? tableTop(entry.table) : null;
  if (
    floating.length !== 1 ||
    plan.inlineFlows.length !== 1 ||
    plan.sequence[at]?.tableIndex !== tableIndex ||
    lines?.inlineTableIndices === undefined ||
    [...before, ...after].some((row) => row.kind !== 'gap') ||
    !(top > 0)
  )
    return plan;
  const [{ indices, flow }] = plan.inlineFlows,
    above = before.reduce((sum, row) => sum + row.height, 0),
    last = flow.rows.at(-1);
  const start = flow.rows.slice(0, -1).reduce((sum, row) => sum + row.height, above);
  if (!last || !(start + shownRowHeight(last) <= top)) return plan;
  // Only the space below the last line gives way to the table.
  const rows = [...flow.rows.slice(0, -1), { ...last, height: Math.min(last.height, top - start) }];
  return {
    ...plan,
    sequence: [...before, lines, plan.sequence[at]],
    inlineFlows: [{ indices, flow: { ...flow, rows } }],
  };
}

/**
 * A line of the paragraph whose letters end above the table stays there: all 28 lines with text that
 * Hancom Office saved beside such a table do. Only the space below the last of them gives way to
 * the table, and the space below the paragraph with it when no line is left for the other side.
 */
export function belowHostFloatingTableFlow(paragraph, entries, flow, { columns = false } = {}) {
  if (
    columns ||
    flow?.state !== 'measured' ||
    !Array.isArray(flow.sequence) ||
    entries?.length !== 1 ||
    !entries[0] ||
    typeof entries[0] !== 'object' ||
    !usesDocumentFontMetrics(paragraph?.paragraphShape?.spacingFormat) ||
    typeof paragraph.text !== 'string' ||
    !paragraph.text.startsWith('\ufffc')
  )
    return flow;
  const { table, tableIndex } = entries[0],
    source = table?.sourceGeometry;
  const top = tableTop(table);
  if (
    top === null ||
    top <= 0 ||
    table?.parentTableNode !== null ||
    table.section !== paragraph.section ||
    table.hostParagraph !== paragraph.paragraph ||
    !leadingTable(paragraph, table.anchorUnit) ||
    marksAfter(paragraph, table.anchorUnit + 1) ||
    table.pagination.cell_spacing !== 0 ||
    source.geometry.treat_as_character !== false ||
    source.text_wrap !== 1 ||
    source.text_flow !== 0 ||
    // This paragraph path also accepts an unspecified hold_anchor.
    ![false, null].includes(source.hold_anchor) ||
    !Number.isSafeInteger(tableIndex) ||
    tableIndex < 0
  )
    return flow;
  const at = flow.sequence.findIndex((row) => row.tableIndex === tableIndex);
  const before = flow.sequence.slice(0, at),
    rest = flow.sequence.slice(at + 1);
  if (at < 0 || at > 1 || before.some((row) => row.kind !== 'gap')) return flow;
  const trailing = rest.at(-1)?.kind === 'gap' ? [rest.pop()] : [];
  const rows = rest,
    above = before[0]?.height ?? 0;
  if (!rows.length || flow.rowCount !== before.length + rows.length + trailing.length) return flow;
  let unit = table.anchorUnit + 1,
    previousY = -Infinity,
    prefix = 0;
  for (const [index, row] of rows.entries()) {
    const ink = plainDocumentTextInkHeight(row);
    if (
      ink === null ||
      row.section !== paragraph.section ||
      row.paragraph !== paragraph.paragraph ||
      !Number.isFinite(row.y) ||
      row.y < 0 ||
      row.y < previousY ||
      !Number.isFinite(row.y + ink) ||
      row.startUnit !== unit ||
      !Number.isSafeInteger(row.endUnit) ||
      row.endUnit < unit ||
      row.text !== paragraph.text.slice(unit, row.endUnit)
    )
      return flow;
    if (prefix === index && above + row.y + ink <= top) prefix++;
    previousY = row.y;
    unit = row.endUnit;
  }
  if (!prefix || unit !== paragraph.text.length) return flow;
  const lines = rows.slice(0, prefix),
    last = lines[prefix - 1];
  lines[prefix - 1] = { ...last, height: Math.min(last.height, top - above - last.y) };
  const below = rows.slice(prefix);
  return {
    ...flow,
    sequence: [...before, ...lines, flow.sequence[at], ...below, ...(below.length ? trailing : [])],
  };
}
