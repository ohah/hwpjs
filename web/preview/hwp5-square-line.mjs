import { colorrefCss } from './colorref-css.mjs';

// The paired HWPX stores EMPTY_BOX + fill on both ends. The observed HWP5
// encoding (6, 6) differs from the older arrow table. Do not remap other lines.
// The writer retains a flat brush and a radial brush even on this open line.
export function pairedSquareLine(source, style, endpoint) {
  const g = style.gradient;
  if (
    style.fileVersion !== 0x05010001 ||
    style.tailLayout !== 'alpha_shadow_metadata' ||
    style.borderLayout !== 'observed13' ||
    style.border?.attributes?.raw !== 0xc0061841 ||
    style.border.width !== 0 ||
    style.border.outline !== 0 ||
    source.flags !== 0x046a2000 ||
    source.component_attributes !== 0x80000 ||
    source.rotation_angle !== 0 ||
    source.matrix_pairs !== 1 ||
    source.component_extra_bytes !== 87 ||
    endpoint.attributes !== 0 ||
    style.fill_flags !== 5 ||
    style.additional_bytes !== 1 ||
    style.pattern?.kind !== -1 ||
    !colorrefCss(style.pattern.background) ||
    !colorrefCss(style.pattern.foreground) ||
    style.alpha?.pattern !== 0 ||
    style.alpha?.gradient !== 0 ||
    style.shadow?.kind !== 0 ||
    g?.kind !== 2 ||
    g.center_x !== 50 ||
    g.center_y !== 50 ||
    g.angle !== 0 ||
    g.blur !== 50 ||
    g.blur_center !== 50 ||
    g.positions.length !== 0 ||
    g.colors.length !== 2 ||
    !g.colors.every((c) => colorrefCss(c))
  )
    return false;
  const [start, end] = endpoint.points;
  return (
    start[0] === 0 &&
    start[1] === 0 &&
    ((source.width === 0 && source.height > 588) || (source.height === 0 && source.width > 588)) &&
    [source.width, source.height].every((size, i) =>
      size === 0 ? end[i] === 0 : Math.abs(end[i] - size) < 0.01,
    )
  );
}
