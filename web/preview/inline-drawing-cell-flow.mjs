import { measureInlineObjectParagraph } from './inline-object-paragraph-measurement.mjs';
import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { layoutContent } from './layout.mjs';
import { inlinePictureIndex } from './picture-inline.mjs';
import { pictureTextMeasure } from './picture-text-measurement.mjs';
import { hasPictureSourceErrors } from './picture-source-validation.mjs';

// Only host rows enter the cell flow. Drawing text remains a measured owned
// descriptor and is projected after the real cell page is selected.
export function measureInlineDrawingCellFlow(input, entries, content) {
  const selected = entries.filter(
    (e) =>
      e.owner.tableCell?.tableNode === input.table.tableNode &&
      e.owner.tableCell.listNode === input.cell.listNode &&
      e.drawing.section === input.table.section,
  );
  if (!selected.length) return null;
  const fail = (error) => ({
    state: 'unavailable',
    error,
    section: input.table.section,
    tableNode: input.table.tableNode,
    listNode: input.cell.listNode,
  });
  if (
    input.table.parentTableNode != null ||
    input.columnContext?.declaration?.count > 1 ||
    content.tables.some(
      (t) =>
        t.section === input.table.section &&
        t.parentTableNode === input.table.tableNode &&
        t.parentListNode === input.cell.listNode,
    )
  )
    return fail('UnsupportedCellInlineDrawingCombination');
  if (
    !Array.isArray(input.pictures) ||
    Array.from(input.pictures).some(
      (p) =>
        !p ||
        !p.owner ||
        !Number.isInteger(p.pictureNode) ||
        p.pictureNode < 0 ||
        p.pictureNode > 0xffffffff ||
        p.section !== input.table.section ||
        p.geometry?.treatAsCharacter !== true ||
        p.caption != null ||
        hasPictureSourceErrors(p) ||
        p.owner?.anchorNode !== p.pictureNode ||
        p.owner.paragraph !== p.paragraph ||
        p.owner.anchorUnit !== p.anchorUnit,
    )
  )
    return fail('UnsupportedCellInlineDrawingPictures');
  const pictures = inlinePictureIndex({ paragraphs: input.paragraphs, pictures: input.pictures });
  if (
    pictures.size !== input.pictures.length ||
    new Set(input.pictures.map((p) => p.pictureNode)).size !== input.pictures.length ||
    [...pictures.values()].some((item) => !item)
  )
    return fail('InvalidCellInlineDrawingPictures');
  const measure = pictureTextMeasure(pictures, [], input.measure);
  const rows = [],
    descriptors = [];
  let height = 0,
    internalRows = 0;
  for (const paragraph of input.paragraphs) {
    const local = selected.filter((e) => e.drawing.hostParagraph === paragraph.paragraph);
    internalRows += local.reduce(
      (sum, entry) => sum + (entry.measured.rowCount ?? entry.measured.text.rows.length),
      0,
    );
    const budget = input.maxRows - rows.length - internalRows;
    if (budget < 1) return fail('TableCellMeasurementLimit');
    const last = paragraph === input.paragraphs.at(-1),
      ends = last || !usesDocumentFontMetrics(paragraph.paragraphShape?.spacingFormat);
    const measured = local.length
      ? measureInlineObjectParagraph(
          paragraph,
          local.map(({ drawing, measured }) => ({
            objectNode: drawing.drawingNode,
            unit: drawing.anchorUnit,
            width: measured.width,
            height: measured.height,
          })),
          input.width,
          measure,
          {
            maxRows: budget,
            compactLines: true,
            allowLineOverflow: true,
            includeTerminalAfter: !last,
            // The space below the last line goes on where another paragraph of the cell follows.
            compactTerminalAdvance: ends,
            textAnchorUnits: input.pictures
              .filter((p) => p.section === paragraph.section && p.paragraph === paragraph.paragraph)
              .map((p) => p.anchorUnit),
          },
        )
      : layoutContent(
          {
            paragraphs: [paragraph],
            pictures: input.pictures.filter(
              (p) => p.section === paragraph.section && p.paragraph === paragraph.paragraph,
            ),
            limited: false,
          },
          input.width,
          measure,
          budget,
          {
            documentBody: true,
            compactLines: true,
            includeTerminalAfter: !last,
            // The space below the last line goes on where another paragraph of the cell follows.
            compactTerminalAdvance: ends,
          },
        );
    if (measured.state === 'unavailable') return measured;
    if (measured.limited || !Number.isFinite(height + measured.height))
      return fail('TableCellMeasurementLimit');
    // A page that ends in the cell keeps a line only where its drawings fit as well.
    const inkOf = (index) =>
      Math.max(
        0,
        ...(measured.anchors ?? []).filter((a) => a.rowIndex === index).map((a) => a.height),
      );
    rows.push(
      ...measured.rows.map((row, index) => {
        const ink = row.kind === 'text' ? inkOf(index) : 0;
        return { ...row, y: row.y + height, ...(ink > 0 && { inlineObjectInkHeight: ink }) };
      }),
    );
    descriptors.push(...local);
    height += measured.height;
  }
  if (descriptors.length !== selected.length) return fail('AmbiguousCellInlineDrawingOwner');
  return { rows, height, width: input.width, limited: false, inlineDrawings: descriptors };
}
