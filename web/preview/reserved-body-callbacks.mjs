import { sharesOwnLine } from './object-own-line.mjs';
import { measureReservedBodyRow } from './reserved-body-row.mjs';
import { isPositionedBodySource } from './positioned-row-fragments.mjs';

export function canCombinePictureReservations(columnZones, reservations) {
  return (
    Array.isArray(reservations) &&
    (columnZones ||
      (reservations.length > 0 && reservations.every((item) => item?.leftBodyTable === true)))
  );
}

// A prefix rebuild has new row carriers. Only reuse the relative fragments
// of a plain paragraph. Inline object sizes can depend on the prefix.
function freeLine(cache, row, context, measure) {
  const p = row.paragraphSource;
  if (
    !cache ||
    !isPositionedBodySource(row) ||
    typeof p?.text !== 'string' ||
    p.text.includes('\ufffc') ||
    p.section !== row.section ||
    p.paragraph !== row.paragraph ||
    row.endUnit !== p.text.length ||
    (row.firstLineUnit ?? 0) !== 0 ||
    !Number.isFinite(context.y)
  )
    return measureReservedBodyRow(row, context, [], measure);
  let lines = cache.get(p);
  const { x, width } = context.column,
    known = lines?.get(row.startUnit);
  if (known?.x === x && known.width === width && known.text === p.text)
    return { state: 'measured', y: context.y, row: { ...row, ...known.geometry } };
  const measured = measureReservedBodyRow(row, context, [], measure);
  if (measured.state === 'measured') {
    if (!lines) cache.set(p, (lines = new Map()));
    const { endUnit, height, positionedFragments, flowParagraphBox } = measured.row;
    lines.set(row.startUnit, {
      x,
      width,
      text: p.text,
      geometry: { endUnit, height, positionedFragments, flowParagraphBox },
    });
  }
  return measured;
}

/** One request's row advancement and remeasurement share the same reservations. */
export function createReservedBodyCallbacks(
  reservations,
  measure,
  { rowY, maxIterations = 32, free = new WeakMap(), freeLines } = {},
) {
  if (
    !Array.isArray(reservations) ||
    typeof measure !== 'function' ||
    (rowY !== undefined && typeof rowY !== 'function') ||
    !Number.isSafeInteger(maxIterations) ||
    maxIterations < 1 ||
    maxIterations > 1000
  )
    return { state: 'unavailable', error: 'InvalidReservedBodyCallbacks' };
  const around = (row) => reservations.filter((item) => !sharesOwnLine(row, item));
  const occupied = new Set(reservations.map((item) => item?.pageOrdinal));
  // On a page without an object, the lines of a row do not depend on where it stands.
  const measureRow = (row, context) => {
    if (occupied.has(context.pageOrdinal))
      return measureReservedBodyRow(row, context, around(row), measure);
    const { x, width } = context.column,
      known = free.get(row);
    if (known?.x === x && known.width === width) return { ...known.measured, y: context.y };
    const measured = freeLine(freeLines, row, context, measure);
    if (measured.state === 'measured') free.set(row, { x, width, measured });
    return measured;
  };
  let failure, diagnostic;
  const record = (error, row, context, stage, measuredY) => {
    failure = error;
    diagnostic = { layoutStage: stage };
    for (const key of ['section', 'paragraph', 'startUnit'])
      if (Number.isSafeInteger(row?.[key]) && row[key] >= 0) diagnostic[key] = row[key];
    for (const key of ['pageOrdinal', 'columnOrdinal'])
      if (Number.isSafeInteger(context?.[key]) && context[key] >= 0) diagnostic[key] = context[key];
    if (Number.isFinite(context?.y)) diagnostic.expectedY = context.y;
    if (Number.isFinite(measuredY)) diagnostic.measuredY = measuredY;
  };
  return {
    state: 'ready',
    failure: () => failure,
    diagnostic: () => (diagnostic ? { ...diagnostic } : undefined),
    rowY(row, context) {
      let y = rowY?.(row, context) ?? context.y;
      if (!Number.isFinite(y) || y < context.y) {
        record('InvalidReservedPictureAdvance', row, context, 'reserved-row-origin', y);
        return NaN;
      }
      if (!row.paragraphSource) return y;
      for (let attempt = 0; attempt < maxIterations; attempt++) {
        const measured = measureRow(row, { ...context, y });
        if (measured.state !== 'measured') {
          record(measured.error, row, context, 'reserved-row-advance');
          return NaN;
        }
        const next = rowY?.(row, { ...context, y: measured.y }) ?? measured.y;
        if (!Number.isFinite(next) || next < measured.y) {
          record('InvalidReservedPictureAdvance', row, context, 'reserved-row-advance', next);
          return NaN;
        }
        if (next === measured.y) return next;
        y = next;
      }
      record('ReservedPictureAdvanceLimit', row, context, 'reserved-row-advance', y);
      return NaN;
    },
    measurePositionedRow(source, row, context) {
      if (!source.paragraphSource) return row;
      const measured = measureRow(source, context);
      if (measured.state !== 'measured' || measured.y !== context.y) {
        record(
          measured.error ?? 'UnresolvedReservedPictureAdvance',
          source,
          context,
          'reserved-row-remeasure',
          measured.y,
        );
        return null;
      }
      return measured.row;
    },
  };
}
