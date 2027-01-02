import { paginateBodyRows } from './page-row-flow.mjs';
import { bodyRowSources } from './body-row-sources.mjs';
import {
  canCombinePictureReservations,
  createReservedBodyCallbacks,
} from './reserved-body-callbacks.mjs';

/**
 * The lines that come in know the size of every object that stands in them. The measure of the caller
 * may know only some of them, as a shape is measured where its line was made.
 */
function measureWithObjects(rows, measure) {
  const sizes = new Map();
  for (const row of rows) {
    if (row.kind !== 'text' || row.spacingBasisHeight === undefined || !row.boundaries) continue;
    for (const [index, { unit, x }] of row.boundaries.slice(0, -1).entries()) {
      const width = row.boundaries[index + 1].x - x;
      if (row.text[unit - row.startUnit] === '\ufffc' && width > 0)
        sizes.set(`${row.section}:${row.paragraph}:${unit}`, {
          width,
          height: row.textHeight,
          spacingBasisHeight: row.spacingBasisHeight,
        });
    }
  }
  if (!sizes.size || typeof measure !== 'function') return measure;
  return (text, paragraph, unit, kind) => {
    const size = measure(text, paragraph, unit, kind);
    // An object that the measure does not know comes with the sign that stands for it.
    if (kind !== 'text' || !text || size?.spacingBasisHeight !== undefined) return size;
    return sizes.get(`${paragraph.section}:${paragraph.paragraph}:${unit}`) ?? size;
  };
}

/** Reuse the selected table/body paginator while shaping text in reserved regions. */
export function paginateReservedBodyRows(
  rows,
  setting,
  flows,
  paragraphs,
  reservations,
  measure,
  { splitUnit, freeLines, ...options } = {},
  paginate = paginateBodyRows,
) {
  if (typeof paginate !== 'function' || options.measurePositionedRow !== undefined)
    return { state: 'unavailable', error: 'InvalidReservedBodyPaginator' };
  const sources = bodyRowSources(rows, paragraphs, { maxRows: options.maxRows, splitUnit });
  if (sources.state !== 'prepared') return sources;
  const callbacks = createReservedBodyCallbacks(reservations, measureWithObjects(rows, measure), {
    rowY: options.rowY,
    freeLines,
  });
  if (callbacks.state !== 'ready') return callbacks;
  const { measureRow } = options;
  const result = paginate(sources.rows, setting, flows, {
    ...options,
    // A line of a column is still one that is measured where it stands.
    ...(measureRow && {
      measureRow(source, width) {
        const row = measureRow(source, width);
        return source.paragraphSource && row ? { ...source, height: row.height } : row;
      },
    }),
    // Include the outer regions in a single pass around a table and its pictures.
    ...(canCombinePictureReservations(options.columnZones, reservations) && {
      reservedBody: { reservations, rowY: options.rowY, callbacks },
    }),
    rowY: callbacks.rowY,
    measurePositionedRow: callbacks.measurePositionedRow,
  });
  return callbacks.failure()
    ? { state: 'unavailable', error: callbacks.failure(), ...callbacks.diagnostic() }
    : result;
}
