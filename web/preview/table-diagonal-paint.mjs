import { tableBorderStrokeParts } from './table-border-stroke.mjs';

/** The lines of each direction, as points in parts of the width and the height of the cell. */
const PATHS = {
  rising: [
    [0, 1],
    [1, 0],
  ],
  falling: [
    [0, 0],
    [1, 1],
  ],
  // Hancom Office keeps the middle fifth of a bent diagonal level.
  rising_bent: [
    [0, 1],
    [0.4, 0.5],
    [0.6, 0.5],
    [1, 0],
  ],
  falling_bent: [
    [0, 0],
    [0.4, 0.5],
    [0.6, 0.5],
    [1, 1],
  ],
  center_horizontal: [
    [0, 0.5],
    [1, 0.5],
  ],
  center_vertical: [
    [0.5, 0],
    [0.5, 1],
  ],
};
const PAIRS = {
  cross: ['rising', 'falling'],
  cross_bent: ['rising_bent', 'falling_bent'],
  center_cross: ['center_horizontal', 'center_vertical'],
};

// Source adapters own raw styles; only strokes that can be drawn reach this painter.
export function tableDiagonalPaintPlan(direction, stroke) {
  if (direction === 'none') return {};
  if (direction === null)
    return {
      diagonalDiagnostic: { state: 'unsupported', reason: 'UnsupportedTableDiagonalShape' },
    };
  const directions = PAIRS[direction] ?? [direction];
  if (!directions.every((name) => Object.hasOwn(PATHS, name)) || !stroke)
    return {
      diagonalDiagnostic: { state: 'unsupported', reason: 'UnsupportedTableDiagonalStroke' },
    };
  if (stroke.none) return {};
  const diagonals = directions.map((direction) => ({ ...stroke, direction }));
  return validTableDiagonals(diagonals)
    ? { diagonals }
    : { diagonalDiagnostic: { state: 'unsupported', reason: 'UnsupportedTableDiagonalStroke' } };
}

export function validTableDiagonals(diagonals) {
  return (
    Array.isArray(diagonals) &&
    diagonals.length <= 2 &&
    new Set(diagonals.map((s) => s?.direction)).size === diagonals.length &&
    Array.from(diagonals).every(
      (s) =>
        s &&
        Object.hasOwn(PATHS, s.direction) &&
        Number.isFinite(s.width) &&
        s.width > 0 &&
        typeof s.color === 'string' &&
        /^#[0-9a-f]{6}$/i.test(s.color) &&
        tableBorderStrokeParts(s) !== null &&
        s.edge === undefined,
    )
  );
}

export function paintTableDiagonals(ctx, box, diagonals, scrollTop) {
  if (
    !validTableDiagonals(diagonals) ||
    !box ||
    ![
      box.x,
      box.y,
      box.width,
      box.height,
      scrollTop,
      box.x + box.width,
      box.y - scrollTop,
      box.y - scrollTop + box.height,
    ].every(Number.isFinite) ||
    box.width <= 0 ||
    box.height <= 0
  )
    return false;
  if (!diagonals.length) return true;
  const x = box.x,
    y = box.y - scrollTop;
  // This clip intersects the caller's row/scroll clip in its current transform.
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(x, y, box.width, box.height);
    ctx.clip();
    ctx.setLineDash([]);
    ctx.lineCap = 'butt';
    ctx.lineDashOffset = 0;
    for (const stroke of diagonals) {
      const points = PATHS[stroke.direction].map(([across, down]) => [
        x + across * box.width,
        y + down * box.height,
      ]);
      ctx.strokeStyle = stroke.color;
      for (const part of tableBorderStrokeParts(stroke)) {
        ctx.setLineDash(part.dash);
        ctx.lineCap = part.round ? 'round' : 'butt';
        ctx.lineWidth = part.width;
        for (let index = 1; index < points.length; index++) {
          const [from, to] = [points[index - 1], points[index]];
          const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
          const across = (part.offset * (from[1] - to[1])) / length,
            down = (part.offset * (to[0] - from[0])) / length;
          ctx.beginPath();
          ctx.moveTo(from[0] + across, from[1] + down);
          ctx.lineTo(to[0] + across, to[1] + down);
          ctx.stroke();
        }
      }
    }
  } finally {
    ctx.restore();
  }
  return true;
}
