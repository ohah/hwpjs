import { projectGroupedShape } from './grouped-shape-page-projection.mjs';
import { layoutDrawingText } from './drawing-text-layout.mjs';
import { layoutTransformedDrawingText } from './drawing-transformed-text-layout.mjs';
import { pageQuad } from './turned-quad.mjs';

/** Upright text uses the final group rectangle, not another scale transform. A turned box turns it. */
export function layoutGroupedDrawingText(
  drawing,
  root,
  paragraphs,
  declaration,
  pageRows,
  measure,
  options,
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (drawing?.source?.caption != null) return unavailable('UnsupportedGroupedDrawingCaption');
  const projected = projectGroupedShape(drawing, root, paragraphs, pageRows);
  if (projected.state !== 'placed') return projected;
  const placed = pageQuad(projected.points);
  if (!placed) return unavailable('UnsupportedGroupedDrawingTextTransform');
  const { rectangle, quad } = placed;
  const members = paragraphs.filter(
    (p) => p.section === drawing.section && p.drawingText?.drawingNode === drawing.drawingNode,
  );
  if (new Set(members.map((p) => p.paragraph)).size !== members.length)
    return unavailable('AmbiguousDrawingTextParagraph');
  const own = { ...options, compactLines: true };
  const text = quad
    ? layoutTransformedDrawingText(drawing, members, declaration, projected.rectangle, measure, own)
    : layoutDrawingText(drawing, members, declaration, rectangle, measure, own);
  if (text.state !== 'placed') return text;
  return {
    ...text,
    rectangle,
    ...(quad && { quad }),
    pageOrdinal: projected.pageOrdinal,
    rows: text.rows.map((row) => ({
      ...row,
      pageOrdinal: projected.pageOrdinal,
      referenceBoxes: projected.referenceBoxes,
    })),
  };
}
