import { projectGroupedShape } from './grouped-shape-page-projection.mjs';
import { layoutDrawingText } from './drawing-text-layout.mjs';
import { layoutTransformedDrawingText } from './drawing-transformed-text-layout.mjs';
import { isVerticalText, layoutVerticalDrawingText } from './drawing-vertical-text.mjs';
import { affineBox } from './affine-point-geometry.mjs';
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
  const vertical = !quad && isVerticalText(drawing.source.text);
  const layout = vertical ? layoutVerticalDrawingText : layoutDrawingText;
  const text = quad
    ? layoutTransformedDrawingText(drawing, members, declaration, projected.rectangle, measure, own)
    : layout(drawing, members, declaration, rectangle, measure, own);
  if (text.state !== 'placed') return text;
  // 세로쓰기 줄의 회전은 그릴 때 적용하지만, 묶음의 충돌 영역은 지금 쪽 좌표로 구합니다.
  const bounds =
    vertical && text.textBounds ? affineBox(text.transform, text.textBounds) : text.textBounds;
  if (text.textBounds && !bounds) return unavailable('InvalidDrawingTextLayout');
  return {
    ...text,
    ...(bounds && { textBounds: bounds }),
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
