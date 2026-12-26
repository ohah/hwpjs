import { visibleBorderShapes } from './border-plan.mjs';
import { paintTableBorder } from './table-border-paint.mjs';

/** The border and fill of every character shape that draws one, by character shape id. */
export function characterBorderPlans(content) {
  const visible = visibleBorderShapes(content.characterBorders ?? undefined);
  return new Map(Array.from(visible, ([id, { plan }]) => [id, plan]));
}

/**
 * One box for each stretch of a row whose letters share a border or fill.
 * `letterAt(unit)` gives { plan, top, height } of a letter, or null without a border.
 */
export function characterBorderBoxes(row, letterAt) {
  const boxes = [];
  let last = null;
  for (let index = 0; index < row.boundaries.length - 1; index++) {
    const start = row.boundaries[index],
      end = row.boundaries[index + 1];
    const letter =
      row.text[start.unit - row.startUnit] === '\ufffc' ? null : letterAt(start.unit);
    // Spaces that hang past the end of the line stay without a border.
    const right = row.width > 0 ? Math.min(end.x, Math.max(row.width, start.x)) : end.x;
    if (!letter || !(right > start.x)) {
      if (!letter) last = null;
      continue;
    }
    const bottom = letter.top + letter.height;
    if (last?.plan.look === letter.plan.look) {
      last.right = right;
      last.top = Math.min(last.top, letter.top);
      last.bottom = Math.max(last.bottom, bottom);
    } else {
      last = { plan: letter.plan, x: start.x, right, top: letter.top, bottom };
      boxes.push(last);
    }
  }
  return boxes;
}

export function paintCharacterBorders(ctx, boxes, left, scrollTop, options) {
  for (const { plan, x, right, top, bottom } of boxes)
    paintTableBorder(
      ctx,
      { x: left + x, y: top, width: right - x, height: bottom - top },
      {
        ...(plan.strokes.length
          ? { state: 'strokes', strokes: plan.strokes }
          : { state: 'none' }),
        ...(plan.fill ? { fill: plan.fill } : {}),
      },
      scrollTop,
      options,
    );
}
