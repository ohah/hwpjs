import { lineBelowStackedTables } from './own-line-below-table.mjs';
import { fieldEndAtHeldTable } from './held-page-table.mjs';
import { layoutContent } from './layout.mjs';
import { paragraphSpacePixels } from './paragraph-geometry.mjs';
import { structuralAnchorUnits } from './structural-anchor-units.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { inlineTableHostAnchors } from './inline-table-host-anchors.mjs';
import { paragraphSlice } from './paragraph-slice.mjs';

// 블록 표 사이의 호스트 텍스트도 원래 UTF-16 좌표로 조판합니다.
export function measureBlockTableHost(
  paragraph,
  entries,
  width,
  measure,
  maxRows,
  { overlays = [], textAnchors = [] } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    !Array.isArray(entries) ||
    !entries.length ||
    entries.some(
      (entry) =>
        !entry?.table ||
        entry.table.section !== paragraph?.section ||
        entry.table.hostParagraph !== paragraph?.paragraph ||
        !Number.isSafeInteger(entry.tableIndex) ||
        entry.tableIndex < 0,
    ) ||
    new Set(entries.map((entry) => entry.tableIndex)).size !== entries.length
  )
    return unavailable('InvalidBlockTableAnchorPosition');
  if (typeof paragraph?.text !== 'string' || !Number.isSafeInteger(maxRows) || maxRows < 1)
    return unavailable('TablePagePlanLimit');
  const anchors = entries.map(({ table, tableIndex }) => ({ unit: table.anchorUnit, tableIndex }));
  let structural;
  try {
    structural = structuralAnchorUnits(paragraph);
  } catch (error) {
    return unavailable(error.message);
  }
  const ownership = inlineTableHostAnchors(
    paragraph,
    entries.map(({ table }) => ({
      section: table.section,
      paragraph: table.hostParagraph,
      anchorUnit: table.anchorUnit,
      node: table.tableNode,
    })),
    overlays,
    textAnchors,
  );
  if (ownership.state !== 'resolved') return unavailable('InvalidBlockTableAnchorPosition');
  const zeroWidth = new Set(ownership.zeroWidthUnits),
    floating = new Set(overlays.map((anchor) => anchor.anchorUnit));
  // A page number position and its restart can share the table's line.
  // Keep the units for numbering and caret placement after ownership validation.
  const controls = paragraph.pageControls ?? [];
  const pageMarks = new Set(controls.filter((c) => c.kind === 'hide').map((c) => c.unit));
  if (
    entries.length === 1 &&
    entries[0].table.sourceGeometry?.geometry?.treat_as_character === false &&
    anchors[0].unit === paragraph.text.length - 1 &&
    controls.length === 2 &&
    controls[0].kind === 'position' &&
    controls[1].kind === 'restart' &&
    controls[0].unit + 1 === controls[1].unit &&
    controls[1].unit + 1 === anchors[0].unit
  ) {
    for (const control of controls) pageMarks.add(control.unit);
  }
  // A numbered paragraph may start with a page restart and a header table.
  // The list marker belongs to the text after the table.
  if (
    entries.length === 1 &&
    entries[0].table.sourceGeometry?.geometry?.treat_as_character === false &&
    paragraph.numberingLabel?.kind === 'number' &&
    controls[0]?.kind === 'restart' &&
    controls[0].unit < anchors[0].unit &&
    /[^\ufffc]/u.test(paragraph.text.slice(anchors[0].unit + 1))
  )
    pageMarks.add(controls[0].unit);
  // A position directly before the first block table can share its line.
  // The text pass below still measures a prefix containing actual letters.
  if (
    controls.length === 1 &&
    controls[0].kind === 'position' &&
    entries[0].table.sourceGeometry?.geometry?.treat_as_character === false &&
    controls[0].unit + 1 === anchors[0].unit
  )
    pageMarks.add(controls[0].unit);
  const fieldEnd = entries.length === 1 && fieldEndAtHeldTable(paragraph, entries[0].table);
  if (fieldEnd) pageMarks.add(0);
  anchors.sort((a, b) => a.unit - b.unit);
  const sequence = [];
  let rows = 0,
    cursor = 0,
    opening = null;
  const gap = (value) => {
    const height = paragraphSpacePixels(value);
    if (height > 0) {
      sequence.push({
        kind: 'gap',
        text: '',
        section: paragraph.section,
        paragraph: paragraph.paragraph,
        height,
      });
      rows++;
    }
  };
  const text = (end) => {
    if (end === cursor) return true;
    let onlyStructural = true;
    for (let unit = cursor; unit < end; unit++)
      if (!structural.has(unit)) {
        onlyStructural = false;
        break;
      }
    if (onlyStructural) return true;
    if (rows >= maxRows) return false;
    // Floating objects beside a table are tied to this place but open no line.
    let onlyObjects = true,
      onlyPageMarks = true;
    for (let unit = cursor; unit < end && onlyObjects; unit++) {
      if (structural.has(unit) || pageMarks.has(unit)) continue;
      onlyPageMarks = false;
      onlyObjects = floating.has(unit);
    }
    // 처음 놓는 글이 문단의 첫 줄이다. 앞에 표만 있어도 들여쓰기와 머리표는 여기서 시작한다.
    if (!onlyObjects) opening ??= cursor;
    const slice = paragraphSlice(paragraph, cursor, end, onlyObjects ? end : (opening ?? cursor));
    const measured = layoutContent(
      { paragraphs: [slice], limited: false },
      width,
      (value, _paragraph, unit, kind) =>
        kind === 'text' && value !== '' && zeroWidth.has(unit)
          ? { width: 0, height: textMeasurement(measure('', paragraph, unit, kind)).height }
          : measure(value, paragraph, unit, kind),
      maxRows - rows,
      { documentBody: true },
    );
    if (measured.limited) return false;
    rows += measured.rows.length;
    sequence.push(
      ...(onlyObjects
        ? measured.rows.map((row) => ({
            ...row,
            height: 0,
            textHeight: 0,
            textTop: 0,
            ...(fieldEnd && { heldFieldEnd: true }),
            // A page control still owns a position for the initial caret.
            ...(!onlyPageMarks && { editable: false, selectable: false, sourceObjectAnchor: true }),
          }))
        : measured.rows),
    );
    return true;
  };
  gap(paragraph.paragraphShape?.before);
  for (const anchor of anchors) {
    if (!text(anchor.unit)) return unavailable('TablePagePlanLimit');
    sequence.push({ tableIndex: anchor.tableIndex });
    cursor = anchor.unit + 1;
  }
  if (!text(paragraph.text.length)) return unavailable('TablePagePlanLimit');
  // A leading position keeps its caret, but a stack with no following text
  // still owns one empty line below the last table, as in HWPX.
  if (
    controls.length === 1 &&
    controls[0].kind === 'position' &&
    pageMarks.has(controls[0].unit) &&
    paragraph.text.length === structural.size + 1 + entries.length
  ) {
    const below = lineBelowStackedTables(paragraph, entries, measure);
    if (below) {
      sequence.push(below);
      rows++;
    }
  }
  gap(paragraph.paragraphShape?.after);
  if (rows > maxRows) return unavailable('TablePagePlanLimit');
  return { state: 'measured', sequence, rowCount: rows };
}
