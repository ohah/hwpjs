import { printBoundsContain } from './print-page-scene.mjs';
import {
  floatingEquationFrame,
  placeEquationOnPage,
  placeFloatingEquation,
} from './floating-equation.mjs';

/** The formulas of a layout that stand in front of or behind the text, with their places. */
export function floatingEquationItems(content, layout, keyOf) {
  const owners = new Map(
    content.paragraphs
      .filter((paragraph) => paragraph.floatingEquationFrames?.length)
      .map((paragraph) => [`${paragraph.section}:${paragraph.paragraph}`, paragraph]),
  );
  const items = [];
  if (!owners.size) return items;
  const done = new Set();
  for (const [index, row] of layout.rows.entries()) {
    const paragraph = owners.get(`${row.section}:${row.paragraph}`);
    const sheet = layout.pages?.[row.pageOrdinal];
    if (row.kind !== 'text' || !paragraph || sheet?.section !== row.section) continue;
    for (const paint of paragraph.equationPaint ?? []) {
      const key = keyOf(row.section, row.paragraph, paint.unit);
      if (done.has(key)) continue;
      const frame = floatingEquationFrame(paragraph, paint);
      if (frame?.place) {
        done.add(key);
        const placement = placeEquationOnPage(content, layout, paragraph, paint.unit, frame);
        if (placement) items.push([key, { ...placement, paint, paragraph }]);
        continue;
      }
      const placement = frame && placeFloatingEquation(frame, row, index, paint.unit);
      const bounds = placement?.bounds;
      if (
        !bounds ||
        !printBoundsContain(
          sheet.paper,
          bounds.x,
          bounds.y,
          bounds.x + bounds.width,
          bounds.y + bounds.height,
        )
      )
        continue;
      items.push([key, { ...placement, paint, row, paragraph }]);
    }
  }
  return items;
}
