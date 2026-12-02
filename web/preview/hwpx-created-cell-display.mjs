import { hwpxParagraphGeometry } from './hwpx-paragraph-geometry.mjs';
import { sourceTableCellInsets } from './table-source-insets.mjs';

// Older engines omit the supplemental projection. Their authored HWPX tables
// have zero inherited insets.
export function hwpxCreatedCellDisplay(table, shapes) {
  const shape = shapes?.find((shape) => shape.id === table.resources.paragraph);
  if (!shape) return {};
  const insets = sourceTableCellInsets(
    { sourceGeometry: { in_margin: [0, 0, 0, 0] } },
    { sourceMargin: { has_margin: false } },
  );
  return {
    displayFormat: 'hwpx',
    displayParagraphShape: hwpxParagraphGeometry(shape),
    displayInsets: insets,
  };
}

export function hwpxCreatedCellInsets(cell) {
  const insets = cell.createdCellInsets;
  if (insets === undefined) return {};
  return {
    displayInsets: sourceTableCellInsets(
      { sourceGeometry: { in_margin: insets.effective } },
      { sourceMargin: { has_margin: false } },
    ),
  };
}
