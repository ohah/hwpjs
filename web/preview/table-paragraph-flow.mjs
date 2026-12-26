import { tableLineRegions } from './table-line-regions.mjs';
import { pictureFlowLine } from './picture-flow-line.mjs';
import { pictureParagraphFlow } from './picture-paragraph-flow.mjs';
import { measureDisplayRun } from './text-measurement.mjs';
import { placedTabContext } from './tab-line-context.mjs';
import { intersectPictureLineRegions } from './picture-line-intersections.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphLineOpening } from './paragraph-line-opening.mjs';

function intersectTables(line, tables) {
  const initial = intersectPictureLineRegions(line, []);
  if (initial.state !== 'available') return initial;
  let regions = initial.regions,
    nextY = Infinity;
  for (const { table, rectangle, footprint, fragmentOrdinal, fragmentCount } of tables) {
    const result = tableLineRegions(line, rectangle, table, {
      footprint,
      fragmentOrdinal,
      fragmentCount,
    });
    if (result.state !== 'available') return result;
    const bottom =
      footprint === undefined
        ? rectangle.y +
          rectangle.height +
          hwpUnitPixels(
            fragmentCount !== undefined && fragmentOrdinal < fragmentCount - 1
              ? 0
              : table.sourceGeometry.out_margin[3],
          )
        : footprint.y + footprint.height;
    if (bottom > line.y) nextY = Math.min(nextY, bottom);
    const next = [];
    for (const a of regions)
      for (const b of result.regions) {
        const x = Math.max(a.x, b.x),
          end = Math.min(a.x + a.width, b.x + b.width);
        if (end > x) next.push({ x, width: end - x });
      }
    regions = next;
  }
  return { state: 'available', regions, ...(Number.isFinite(nextY) ? { nextY } : {}) };
}

export function tableFlowLine(paragraph, unit, line, tables, measure, options) {
  return pictureFlowLine(
    paragraph.text,
    unit,
    line,
    tables,
    (text, position, place) =>
      measureDisplayRun(
        text,
        paragraph,
        position,
        'text',
        measure,
        text === '\t' && place && options?.column
          ? placedTabContext(paragraph, { ...place, ...options.column })
          : undefined,
      ),
    paragraph.paragraphShape,
    intersectTables,
    options,
  );
}

/** Measured rectangular table avoidance; page/anchor placement is caller-owned. */
export function tableParagraphFlow(paragraph, box, tables, measure, options = {}) {
  return pictureParagraphFlow(
    paragraph.text,
    box,
    tables,
    (text, unit, place) =>
      measureDisplayRun(
        text,
        paragraph,
        unit,
        'text',
        measure,
        text === '\t' && place ? placedTabContext(paragraph, place) : undefined,
      ),
    {
      ...options,
      paragraphShape: paragraph.paragraphShape,
      lineOpening: (unit, width) => paragraphLineOpening(paragraph, unit, width, measure),
      flowLine: (text, unit, line, items, measured, shape, _regions, opening) =>
        pictureFlowLine(text, unit, line, items, measured, shape, intersectTables, opening),
    },
  );
}
