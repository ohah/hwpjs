import { colorrefCss } from './colorref-css.mjs';
import { selectedGradientSource } from './drawing-gradient-source.mjs';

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

function countsMatch(counts, expected) {
  return (
    Array.isArray(counts) &&
    counts.length === expected.length &&
    expected.every((n, i) => counts[i] === n)
  );
}

export function hwpxRadialCellFill(style, selected, project) {
  const { brush, report, nodes } = selected;
  const [root] = nodes;
  const profile = style.source_color_profile;
  if (
    profile?.verified !== true ||
    profile.id !== 'hangul-10.0.0.5060-xml1.2' ||
    profile.encoding !== 'colorref24' ||
    style.semantic_fill_colors?.length !== 2 ||
    style.semantic_face_colors?.length !== 0 ||
    brush.part_item_index !== 0 ||
    !countsMatch(brush.child_counts, [0, 1, 0]) ||
    !countsMatch(report.kind_counts, [0, 1, 0, 2, 0]) ||
    nodes.some(
      (n) =>
        !Array.isArray(n.raw) ||
        n.raw.length !== 19 ||
        n.unknown_enums !== 0 ||
        n.non_six_hex_colors !== 0,
    ) ||
    report.master_pages !== 0 ||
    report.header_and_sections !== 1 ||
    report.direct_children !== 3 ||
    report.other_attributes !== 0 ||
    report.unknown_enums !== 0 ||
    report.non_six_hex_colors !== 0 ||
    report.color_count_mismatch !== 0 ||
    nodes.length !== 3 ||
    root.kind !== 'gradation' ||
    root.recognized_children !== 2 ||
    root.raw.some((v, i) => (i < 4 || i > 11) && v !== null) ||
    root.raw[9] !== '2' ||
    nodes
      .slice(1)
      .some(
        (n) =>
          n.kind !== 'color' ||
          n.recognized_children !== 0 ||
          n.raw.some((v, i) => i !== 13 && v !== null),
      )
  )
    return null;
  const raw = selectedGradientSource(selected);
  if (
    raw.state !== 'gradient_source' ||
    raw.type !== 'RADIAL' ||
    raw.angle !== '0' ||
    raw.center[0] !== '100' ||
    raw.center[1] !== '0' ||
    raw.step !== '50' ||
    raw.stepCenter !== '50' ||
    raw.alpha !== '0'
  )
    return null;
  const semantic = project(raw);
  if (
    semantic.state !== 'gradient_source' ||
    !raw.colors.every((c, i) => c.toLowerCase() === semantic.colors[i])
  )
    return null;
  return grayRamp(semantic.colors);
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
