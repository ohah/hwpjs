import { equationCellReference, fitsInlineCell, inlineCellBox } from './inline-cell-placement.mjs';
import { printableInlineEquation } from './print-equation-ink.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { printBoundsContain } from './print-page-scene.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { rowTextHeight } from './row-geometry.mjs';
import {
  floatingEquationFrame,
  placeEquationOnPage,
  placeFloatingEquation,
} from './floating-equation.mjs';

export const printEquationKey = (section, paragraph, unit) => `${section}:${paragraph}:${unit}`;

// Recheck the painted foreground against this equation's own style. A
// stale color should never reach Canvas, which ignores invalid CSS colors.
function matchesForeground(paint, node) {
  const style = paint.sourceStyle;
  if (style?.node !== node) return false;
  const raw = style.text_color;
  if (raw == null) return paint.color == null;
  return (
    typeof raw === 'string' &&
    /^#?[0-9a-f]{6}$/i.test(raw) &&
    paint.color === (raw.startsWith('#') ? raw : '#' + raw)
  );
}

function verifiedHost(content, paragraph, flow, node, unit, floating, grids) {
  if (!paragraph.tableCell) {
    return flow.host === 'body' &&
      flow.top_level === true &&
      (floating || paragraph.inlinePrintEquationNodes?.includes(node))
      ? {}
      : null;
  }
  if (floating) return null;
  const cell = equationCellReference(content, paragraph, flow, node, unit, { grids });
  return cell ? { cell } : null;
}

export function printEquationSources(content) {
  const sources = new Map();
  const grids = new Map();
  const flows = content.format === 'hwp5' ? content.currentParagraphFlows : content.paragraphFlows;
  const owners = createProjectionPairIndex(flows ?? [], 'section', 'paragraph');
  const nodes = new Set();
  if (content.equationPaintErrors?.length || content.equationPaintWarnings?.length)
    throw Error('PrintObjectCoverageUnverified:equations');
  for (const paragraph of content.paragraphs) {
    const anchors = paragraph.equations ?? [];
    const paints = paragraph.equationPaint ?? [];
    if (anchors.length !== paints.length) throw Error('PrintObjectCoverageUnverified:equations');
    if (!anchors.length) continue;
    const { section, paragraph: paragraphIndex } = paragraph;
    const host = owners.find(section, paragraphIndex);
    for (const { node, unit } of anchors) {
      const matches = paints.filter((paint) => paint.node === node && paint.unit === unit);
      const floating = matches.length === 1 ? floatingEquationFrame(paragraph, matches[0]) : null;
      const key = printEquationKey(section, paragraphIndex, unit);
      const nodeKey = `${section}:${node}`;
      if (
        content.equationPaintAvailable !== true ||
        host?.count !== 1 ||
        paragraph.clipped ||
        paragraph.tableCaption ||
        paragraph.drawingText ||
        paragraph.drawingCaption ||
        paragraph.pageArea ||
        paragraph.text?.[unit] !== '\ufffc' ||
        matches.length !== 1 ||
        (content.equationSourceStylesAvailable && !matchesForeground(matches[0], node)) ||
        sources.has(key) ||
        nodes.has(nodeKey) ||
        (!floating && !printableInlineEquation(matches[0]))
      )
        throw Error('PrintObjectCoverageUnverified:equations');
      const owner = verifiedHost(content, paragraph, host.first, node, unit, floating, grids);
      if (!owner) throw Error('PrintObjectCoverageUnverified:equations');
      sources.set(key, {
        picture: { section, paragraph: paragraphIndex, anchorUnit: unit },
        paint: matches[0],
        ...owner,
        ...(floating ? { floating } : {}),
      });
      nodes.add(nodeKey);
    }
  }
  return sources;
}

// Check actual glyph bearings and rule ink as well as the layout box.
// A substituted font may extend beyond the measured advance.
export function printEquationInkInside(page, cellBox, left, top, right, bottom) {
  return (
    printBoundsContain(page, left, top, right, bottom) &&
    (!cellBox ||
      fitsInlineCell(cellBox, { x: left, y: top, width: right - left, height: bottom - top }))
  );
}

export function indexPrintEquations(pages, content, rows, boxes) {
  const equations = pages.map(() => new Map());
  const sources = printEquationSources(content);
  if (!sources.size) return equations;
  const hosts = new Map();
  for (const [index, row] of rows.entries()) {
    if (row.kind !== 'text') continue;
    const key = `${row.section}:${row.paragraph}`;
    const entries = hosts.get(key) ?? [];
    entries.push({ row, index });
    hosts.set(key, entries);
  }
  for (const [key, source] of sources) {
    const { picture, paint, floating } = source;
    const candidates = (hosts.get(`${picture.section}:${picture.paragraph}`) ?? []).filter(
      ({ row }) => row.startUnit <= picture.anchorUnit && picture.anchorUnit < row.endUnit,
    );
    const error = () => Error(`PrintEquationPaintIncomplete:${picture.section}:${paint.node}`);
    if (candidates.length !== 1) throw error();
    const { row, index } = candidates[0];
    const page = pages[row.pageOrdinal];
    if (floating) {
      const placement = floating.place
        ? placeEquationOnPage(
            content,
            { rows },
            content.paragraphs.find(
              (item) => item.section === picture.section && item.paragraph === picture.paragraph,
            ),
            picture.anchorUnit,
            floating,
          )
        : placeFloatingEquation(floating, row, index, picture.anchorUnit);
      const bounds = placement?.bounds;
      if (
        !bounds ||
        page?.ordinal !== row.pageOrdinal ||
        page.section !== picture.section ||
        !printBoundsContain(
          page,
          bounds.x,
          bounds.y,
          bounds.x + bounds.width,
          bounds.y + bounds.height,
        )
      )
        throw error();
      equations[page.ordinal].set(key, { ...placement, paint, row, floating: true });
      continue;
    }
    const { width, ascent, descent } = paint.layout.box;
    const height = ascent + descent;
    const at = row.boundaries.findIndex((boundary) => boundary.unit === picture.anchorUnit);
    const advance = row.boundaries[at + 1]?.x - row.boundaries[at]?.x;
    if (
      page?.ordinal !== row.pageOrdinal ||
      page.section !== picture.section ||
      row.transform !== undefined ||
      row.pageClip !== undefined ||
      !Number.isFinite(advance) ||
      Math.abs(advance - width) > 1e-7 ||
      rowTextHeight(row) < height
    )
      throw error();
    const placement = inlinePictureRowPlacement({ picture, width, height }, row, index);
    if (placement.state !== 'placed') throw error();
    const { x, y } = placement.rectangle;
    if (!printBoundsContain(page, x, y, x + width, y + height)) throw error();
    const cellBox = source.cell && inlineCellBox(source.cell, row, boxes);
    if (
      source.cell &&
      (!fitsInlineCell(cellBox, placement.rectangle) ||
        row.text?.[picture.anchorUnit - row.startUnit] !== '\ufffc' ||
        row.boundaries[at + 1]?.unit !== picture.anchorUnit + 1)
    )
      throw error();
    equations[page.ordinal].set(key, { paint, row, x, y, ...(cellBox ? { cellBox } : {}) });
  }
  return equations;
}
