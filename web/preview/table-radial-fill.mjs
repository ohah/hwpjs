import { colorrefCss } from './colorref-css.mjs';
import { selectedGradientSource } from './drawing-gradient-source.mjs';
import { opaqueAlpha } from './drawing-solid-fill.mjs';

// The two source previews agree on 50 opaque gray bands, darkest at the
// upper right. Leave other directions and color interpolation unqualified.
function grayRamp(colors) {
  if (colors.length !== 2 || !Array.from(colors).every((c) => /^#([0-9a-f]{2})\1\1$/i.test(c)))
    return null;
  const [start, end] = colors.map((c) => Number.parseInt(c.slice(1, 3), 16));
  return start < end ? { state: 'radial_gradient', start, end, rasterParity: 'unverified' } : null;
}

export function hwp5RadialCellFill(style) {
  const g = style.gradient;
  if (
    style.fill_flags !== 4 ||
    style.pattern !== null ||
    style.image !== null ||
    style.additional_present !== true ||
    style.additional_bytes !== 1 ||
    style.alpha?.gradient !== 0 ||
    style.alpha.pattern !== null ||
    style.alpha.image !== null ||
    g?.kind !== 2 ||
    g.angle !== 0 ||
    g.center_x !== 100 ||
    g.center_y !== 0 ||
    g.blur !== 50 ||
    g.blur_center !== 50 ||
    !Array.isArray(g.positions) ||
    g.positions.length !== 0 ||
    !Array.isArray(g.colors) ||
    g.colors.length !== 2
  )
    return null;
  return grayRamp(g.colors.map(colorrefCss));
}

export function hwpxRadialCellFill(selected, project) {
  const raw = selectedGradientSource(selected);
  if (
    raw.state !== 'gradient_source' ||
    raw.type !== 'RADIAL' ||
    raw.angle !== '0' ||
    raw.center[0] !== '100' ||
    raw.center[1] !== '0' ||
    raw.step !== '50' ||
    raw.stepCenter !== '50' ||
    !opaqueAlpha(raw.alpha)
  )
    return null;
  const source = project(raw);
  return source.state === 'gradient_source' ? grayRamp(source.colors) : null;
}

export function validRadialCellFill(fill, box) {
  return (
    fill?.state === 'radial_gradient' &&
    Number.isInteger(fill.start) &&
    Number.isInteger(fill.end) &&
    fill.start >= 0 &&
    fill.start < fill.end &&
    fill.end <= 255 &&
    !box.createdCell &&
    box.cellFragment === undefined &&
    !box.transform &&
    !box.pageClip &&
    !box.continuesBefore &&
    !box.continuesAfter
  );
}

export function paintRadialCellFill(ctx, box, fill, scrollTop) {
  if (!validRadialCellFill(fill, box) || typeof ctx.createRadialGradient !== 'function')
    return false;
  const { x, y, width, height } = box;
  const cx = x + width,
    cy = y - scrollTop,
    radius = Math.hypot(width, height);
  if (!(width > 0 && height > 0) || ![cx, cy, radius].every(Number.isFinite)) return false;
  const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
  if (!gradient || typeof gradient.addColorStop !== 'function') return false;
  // Use integer truncation for this profile. Linear fills round instead.
  // Coincident stop pairs keep each interval flat in Canvas.
  const color = (i) => {
    const gray = fill.start + Math.floor(((fill.end - fill.start) * i) / 49);
    return '#' + gray.toString(16).padStart(2, '0').repeat(3);
  };
  gradient.addColorStop(0, color(0));
  for (let i = 0; i < 49; i++) {
    const at = (i + 0.5) / 49;
    gradient.addColorStop(at, color(i));
    gradient.addColorStop(at, color(i + 1));
  }
  gradient.addColorStop(1, color(49));
  ctx.save();
  try {
    ctx.fillStyle = gradient;
    ctx.fillRect(x, cy, width, height);
  } finally {
    ctx.restore();
  }
  return true;
}
