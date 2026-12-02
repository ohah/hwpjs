import { sourceTableCellInsets } from './table-source-insets.mjs';

export function createdCellDisplayInsets(cell) {
  const insets = cell.createdCellInsets;
  if (insets === undefined) return {};
  return {
    displayInsets: sourceTableCellInsets(
      { sourceGeometry: { in_margin: insets.effective } },
      { sourceMargin: { has_margin: false } },
    ),
  };
}
