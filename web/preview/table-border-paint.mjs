import { validRadialCellFill } from './table-radial-fill.mjs';
import { validTableDiagonals, paintTableDiagonals } from './table-diagonal-paint.mjs';
import { validDrawingFill } from './drawing-fill-validation.mjs';
// 행의 변환/clip은 호출자가 공유 paintRowTransform으로 적용합니다.
import { paintTableBackground } from './table-background-paint.mjs';
import { validTableImageFill } from './table-image-fill.mjs';
import { deviceLines } from './device-lines.mjs';
import { cornerReach, tableBorderStrokeParts } from './table-border-stroke.mjs';
function tableEdgeEndpoints(x, y, right, bottom) {
  return [
    [x, y, x, bottom],
    [right, y, right, bottom],
    [x, y, right, y],
    [x, bottom, right, bottom],
  ];
}

// Only complete source plans establish that omitted sides are explicitly NONE.
export function paintTransparentTableLines(ctx, box, plan, scrollTop) {
  if (plan.state !== 'none' && plan.state !== 'strokes') return;
  const { x, width, height } = box;
  const y = box.y - scrollTop;
  const right = x + width;
  const bottom = y + height;
  if (![x, y, right, bottom].every(Number.isFinite) || width <= 0 || height <= 0) return;
  let covered = (box.continuesBefore ? 1 << 2 : 0) | (box.continuesAfter ? 1 << 3 : 0);
  for (const { edge } of plan.strokes ?? []) covered |= 1 << edge;
  if (covered === 15) return;
  ctx.save();
  try {
    ctx.setLineDash([1, 2]);
    ctx.lineDashOffset = 0;
    ctx.lineWidth = 1;
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#ff0000';
    ctx.beginPath();
    for (const [edge, [x1, y1, x2, y2]] of tableEdgeEndpoints(x, y, right, bottom).entries()) {
      if ((covered & (1 << edge)) !== 0) continue;
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}

export function paintTableBorder(
  ctx,
  box,
  plan,
  scrollTop,
  { bitmap, showTableGrid = false, createCanvas, origin, onScreen = false } = {},
) {
  if (
    !box ||
    ![
      box.x,
      box.y,
      box.width,
      box.height,
      scrollTop,
      box.x + box.width,
      box.y + box.height,
      box.y - scrollTop,
      box.y - scrollTop + box.height,
    ].every(Number.isFinite) ||
    box.width <= 0 ||
    box.height <= 0 ||
    !['none', 'strokes'].includes(plan?.state)
  )
    return false;
  if (
    plan.fill &&
    !validDrawingFill(plan.fill) &&
    !validTableImageFill(plan.fill) &&
    !validRadialCellFill(plan.fill, box)
  )
    return false;
  const diagonals = plan.diagonals === undefined ? [] : plan.diagonals;
  if (!validTableDiagonals(diagonals)) return false;
  const strokes = plan.state === 'none' ? [] : plan.strokes;
  if (
    !Array.isArray(strokes) ||
    (plan.state === 'strokes' && !strokes.length) ||
    Array.from(strokes).some(
      (s) =>
        !s ||
        !Number.isInteger(s.edge) ||
        s.edge < 0 ||
        s.edge > 3 ||
        !Number.isFinite(s.width) ||
        s.width <= 0 ||
        typeof s.color !== 'string' ||
        !/^#[0-9a-f]{6}$/i.test(s.color),
    )
  )
    return false;
  let parts = strokes.map(tableBorderStrokeParts);
  if (parts.some((value) => value === null)) return false;
  const lines = onScreen ? deviceLines(ctx) : null;
  if (lines) parts = strokes.map(({ line = 'SOLID', width }) => lines.parts(line, width));
  if (plan.state === 'none' && !diagonals.length && showTableGrid !== true)
    return (
      !plan.fill ||
      (plan.fill.state === 'image' && !bitmap) ||
      paintTableBackground(ctx, box, plan.fill, scrollTop, bitmap, createCanvas)
    );
  const x = box.x,
    y = box.y - scrollTop,
    right = x + box.width,
    bottom = y + box.height;
  const ends = tableEdgeEndpoints(x, y, right, bottom);
  ctx.save();
  try {
    if (
      plan.fill &&
      !(plan.fill.state === 'image' && !bitmap) &&
      !paintTableBackground(ctx, box, plan.fill, scrollTop, bitmap, createCanvas)
    )
      return false;
    if (showTableGrid === true) {
      ctx.setLineDash([]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#aaaaaa';
      ctx.strokeRect(x, y, box.width, box.height);
    }
    if (!paintTableDiagonals(ctx, box, diagonals, scrollTop)) return false;
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    const sides = new Map(strokes.map((stroke, index) => [stroke.edge, parts[index]]));
    let dashed = false;
    for (const [index, stroke] of strokes.entries()) {
      ctx.strokeStyle = stroke.color;
      const [x1, y1, x2, y2] = ends[stroke.edge];
      const vertical = stroke.edge < 2;
      for (const part of parts[index]) {
        const [before, after] = (vertical ? [2, 3] : [0, 1]).map((side) =>
          cornerReach(stroke.edge, part, parts[index], sides.get(side)),
        );
        if (part.dash.length || dashed) {
          dashed = part.dash.length > 0;
          ctx.setLineDash(part.dash);
          ctx.lineCap = part.round ? 'round' : 'butt';
          // The dash starts at the corner of the table: cells that share an edge draw one line.
          ctx.lineDashOffset = !dashed
            ? 0
            : vertical
              ? y1 - before - ((origin?.y ?? box.y) - scrollTop)
              : x1 - before - (origin?.x ?? box.x);
        }
        ctx.lineWidth = part.width;
        const center = (vertical ? x1 : y1) + part.offset,
          at = (vertical ? lines?.across : lines?.down)?.(center, part.width) ?? center;
        ctx.beginPath();
        if (vertical) {
          ctx.moveTo(at, y1 - before);
          ctx.lineTo(at, y2 + after);
        } else {
          ctx.moveTo(x1 - before, at);
          ctx.lineTo(x2 + after, at);
        }
        ctx.stroke();
      }
    }
  } finally {
    ctx.restore();
  }
  return true;
}
