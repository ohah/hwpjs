import { standsApart } from './apart-text.mjs';
import { equationCellReference, inlineCellBox, fitsInlineCell } from './inline-cell-placement.mjs';
import { affineBox } from './affine-point-geometry.mjs';
import { pageVisibleRectangle } from './page-visible-rectangle.mjs';
import { hitTransformedBox } from './transformed-box-hit.mjs';

const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

// Match the complete physical list in reading order. A repeated id or a
// missing paragraph must not redirect a selection to another cell.
function matchesCellParagraphs(content, host, ids) {
  const ref = host.tableCell;
  const members = new Set(ids);
  if (members.size !== ids.length) return false;
  let index = 0;
  for (const p of content.paragraphs) {
    if (p.section !== host.section) continue;
    const cell = p.tableCell;
    if (!members.has(p.paragraph) && cell?.listNode !== ref.listNode) continue;
    if (
      !uint(p.paragraph) ||
      p.paragraph !== ids[index++] ||
      p.selectionOwner !== null ||
      cell?.listNode !== ref.listNode ||
      cell.tableNode !== ref.tableNode ||
      cell.row !== ref.row ||
      cell.column !== ref.column ||
      cell.rowSpan !== ref.rowSpan ||
      cell.columnSpan !== ref.columnSpan
    )
      return false;
  }
  return index === ids.length;
}

function currentCell(content, paragraph, anchor) {
  const sources =
    content.format === 'hwp5' ? content.currentParagraphFlows : content.paragraphFlows;
  if (
    !['hwpx', 'hwp5'].includes(content.format) ||
    paragraph.selectionOwner !== null ||
    !Array.isArray(sources) ||
    paragraph.equations.filter((entry) => entry.unit === anchor.unit).length !== 1
  )
    return null;
  const flows = sources.filter(
    (entry) => entry.section === paragraph.section && entry.paragraph === paragraph.paragraph,
  );
  if (flows.length !== 1) return null;
  return equationCellReference(content, paragraph, flows[0], anchor.node, anchor.unit, {
    verifyParagraphs: (ids) => matchesCellParagraphs(content, paragraph, ids),
    grids: new Map(),
  });
}

export function currentEquationObjectOwner(content, target) {
  const available =
    content?.format === 'hwpx'
      ? content.hwpxEquationDeletionAvailable === true
      : content?.format === 'hwp5' && content.hwp5EquationDeletionAvailable === true;
  if (
    !available ||
    content.limited ||
    content.window ||
    !uint(target?.section) ||
    !uint(target.equationNode)
  )
    return null;
  let observed = null;
  for (const paragraph of content.paragraphs ?? []) {
    if (paragraph.section !== target.section) continue;
    for (const anchor of paragraph.equations ?? []) {
      if (anchor.node !== target.equationNode) continue;
      if (
        observed ||
        paragraph.clipped ||
        paragraph.drawingCaption ||
        (paragraph.pageArea && !standsApart(paragraph)) ||
        paragraph.tableCaption ||
        !uint(anchor.unit) ||
        paragraph.text?.[anchor.unit] !== '\ufffc'
      )
        return null;
      const cell = paragraph.tableCell ? currentCell(content, paragraph, anchor) : null;
      if (
        paragraph.tableCell
          ? !cell
          : !standsApart(paragraph) &&
            paragraph.selectionOwner !== `section:${paragraph.section}:body`
      )
        return null;
      observed = { paragraph, unit: anchor.unit, cell };
    }
  }
  return observed;
}

// Issued after paintEquation finishes: generic anchor rectangles are never receipts.
export function paintedEquationObject(content, paragraph, row, unit, paint, x, y, layout) {
  const target = { kind: 'equation', section: paragraph?.section, equationNode: paint.node };
  const owner = currentEquationObjectOwner(content, target);
  if (
    !owner ||
    owner.paragraph !== paragraph ||
    owner.unit !== unit ||
    row.section !== paragraph.section ||
    row.paragraph !== paragraph.paragraph ||
    ((row.pageArea || row.noteNode !== undefined) && !standsApart(paragraph)) ||
    !(
      paint.plan.requests.some((request) => request.text.length > 0) ||
      [paint.layout.rules, paint.layout.paths, paint.layout.curves, paint.layout.rectangles].some(
        (items) => items?.length,
      )
    )
  )
    return null;
  const { width, ascent, descent } = paint.layout.box;
  const rectangle = { x, y, width, height: ascent + descent };
  if (
    ![x, y, width, rectangle.height].every(Number.isFinite) ||
    width <= 0 ||
    rectangle.height <= 0
  )
    return null;
  const { cell } = owner;
  if (cell) {
    if (
      paint.unit !== unit ||
      !fitsInlineCell(inlineCellBox(cell, row, layout?.boxes), rectangle) ||
      layout.repeatedTableHeaderBoxes?.some(
        (box) =>
          box.section === paragraph.section &&
          box.tableNode === cell.tableNode &&
          (cell.mergedGrid || box.listNode === cell.listNode),
      )
    )
      return null;
  }
  const bounds = row.transform === undefined ? rectangle : affineBox(row.transform, rectangle);
  if (!bounds || (row.pageClip && pageVisibleRectangle(bounds, row.pageClip).state !== 'visible'))
    return null;
  return {
    target,
    ...rectangle,
    ...(row.transform === undefined ? {} : { transform: row.transform }),
    ...(row.pageClip === undefined ? {} : { pageClip: row.pageClip }),
  };
}

export function equationObjectAtPoint(frames, x, y) {
  const hits = (frames ?? []).filter((frame) => hitTransformedBox([frame], x, y));
  return hits.length === 1 ? hits[0].target : null;
}
