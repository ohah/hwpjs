import { hwpUnitPixels } from './hwp-units.mjs';
import { tableInsets } from './table-insets.mjs';

/** Explicit source selection; absent flags/fields are not inferred. */
export function sourceTableCellInsetUnits(table, cell) {
  const flag = cell?.sourceMargin?.has_margin;
  const values =
    flag === true
      ? cell.sourceMargin.margin
      : flag === false
        ? table?.sourceGeometry?.in_margin
        : null;
  if (
    !Array.isArray(values) ||
    values.length !== 4 ||
    !values.every((v) => Number.isSafeInteger(v) && v >= 0 && v <= 0xffffffff)
  )
    return null;
  // A side that was never set is stored as -1 in 32 bits. The stored lines of such cells run up to
  // that edge, so it is no margin and not the one of the table.
  return values.map((v) => (v > 0x7fffffff ? 0 : v));
}

export function sourceTableCellInsets(table, cell) {
  const values = sourceTableCellInsetUnits(table, cell);
  if (!values) return null;
  const [left, right, top, bottom] = values.map(hwpUnitPixels);
  // A split can leave a cell narrower than its own margins. They give way, and a line still fits.
  const room = Number.isFinite(cell?.width) ? Math.max(0, hwpUnitPixels(cell.width) - 1) : Infinity;
  const give = left + right > room ? room / (left + right) : 1;
  return tableInsets({ left: left * give, right: right * give, top, bottom });
}

/** Resolve the explicit source mode once for measurement and projection. */
export function resolveTablePadding(table, padding) {
  if (padding !== 'source') return padding;
  if (!Array.isArray(table?.cells) || table.cells.some((cell) => !cell)) return null;
  const values = new Map();
  for (const cell of table.cells) {
    if (values.has(cell.listNode)) return null;
    const insets = sourceTableCellInsets(table, cell);
    if (!insets) return null;
    values.set(cell.listNode, insets);
  }
  return values;
}
