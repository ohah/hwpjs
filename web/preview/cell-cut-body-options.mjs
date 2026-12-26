import { isFootnoteColumnReservation } from './footnote-column-reservation.mjs';

/** `rowY` keeps lines clear of floating objects. Only a caller that plans with it may allow it. */
export function cellCutBodyOptionsError(options, { positionedRows = false } = {}) {
  return options.columnZones ||
    options.columnDeclaration !== undefined ||
    options.measureRow !== undefined ||
    (options.rowY !== undefined && !positionedRows) ||
    (options.columnBottom !== undefined && !isFootnoteColumnReservation(options.columnBottom))
    ? 'custom-body-flow'
    : null;
}
