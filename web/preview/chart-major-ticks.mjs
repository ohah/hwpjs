// Source tick kind, preview-axis geometry. Length and tick spacing remain preview style.
const kinds = new Set(['cross', 'in', 'none', 'out']);
export function chartMajorTickPolicy(field) {
  if (field === undefined) return { state: 'legacy' };
  if (field === null) return { state: 'absent' };
  if (
    !field ||
    typeof field !== 'object' ||
    !Number.isSafeInteger(field.node) ||
    field.node < 0 ||
    field.node > 0xffffffff
  )
    return { state: 'invalid' };
  if (field.value === null) return { state: 'unknown' };
  return kinds.has(field.value) ? { state: 'explicit', kind: field.value } : { state: 'invalid' };
}

/** O(V+C) visits/output; no history cache or input mutation. Hash membership is fixed four values. */
export function chartMajorTickSegments(layout, primitives, length = 4) {
  const unavailable = (reason) => ({ state: 'unavailable', reason });
  // 2D bars and column/line combinations opt in.
  if (primitives.major_tick_marks === undefined)
    return { state: 'ready', segments: [], policies: null };
  const p = layout.plot;
  if (
    !p ||
    ![p.width, p.height, length].every(Number.isFinite) ||
    p.width <= 0 ||
    p.height <= 0 ||
    length <= 0 ||
    length > 16
  )
    return unavailable('InvalidChartTickGeometry');
  if (!['bar', 'col'].includes(primitives.direction))
    return unavailable('UnsupportedChartTickDirection');
  const marks = primitives.major_tick_marks;
  if (!marks || typeof marks !== 'object') return unavailable('InvalidChartTickPolicy');
  const policies = {
    value: chartMajorTickPolicy(marks.value),
    category: chartMajorTickPolicy(marks.category),
  };
  if (layout.right_ticks)
    policies.rightValue = chartMajorTickPolicy(primitives.right_value_axis.major_tick_mark);
  if (Object.values(policies).some((row) => row.state === 'invalid'))
    return unavailable('InvalidChartTickPolicy');
  const segments = [],
    hidden = layout.axes_hidden ?? { value: false, category: false };
  const horizontal = primitives.direction === 'bar';
  const categoryAxisFraction =
    layout.category_axis_fraction ?? primitives.category_axis_fraction ?? 0;
  if (
    !Number.isFinite(categoryAxisFraction) ||
    categoryAxisFraction < 0 ||
    categoryAxisFraction > 1
  )
    return unavailable('InvalidChartTickGeometry');
  for (const [axis, points] of [
    ['value', layout.ticks],
    ['category', layout.category_boundaries ?? layout.categories],
    ...(layout.right_ticks ? [['rightValue', layout.right_ticks]] : []),
  ]) {
    const policy = policies[axis];
    if (hidden[axis] || policy.state !== 'explicit' || policy.kind === 'none') continue;
    const right = axis === 'rightValue';
    const bottom = !right && (axis === 'value' ? horizontal : !horizontal);
    const position = right ? 'r' : primitives.major_tick_positions?.[axis];
    if (!right && position !== (bottom ? 'b' : 'l')) {
      policies[axis] = { ...policy, state: 'unsupported_position', position: position ?? null };
      continue;
    }
    if (!Array.isArray(points)) return unavailable('InvalidChartTickPositions');
    const inside = policy.kind === 'out' ? 0 : length;
    const outside = policy.kind === 'in' ? 0 : length;
    const foot = axis === 'value' ? (layout.value_axis_fraction ?? 0) * p.width : 0;
    for (const point of points) {
      const fraction = point?.fraction;
      if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1)
        return unavailable('InvalidChartTickPositions');
      if (!bottom && layout.foot_ticks_only && fraction !== 0) continue;
      const position = fraction * (bottom ? p.width : p.height);
      const baseline = axis === 'category' ? p.height * (1 - categoryAxisFraction) : p.height;
      segments.push(
        bottom
          ? { axis, x1: position, y1: baseline - inside, x2: position, y2: baseline + outside }
          : {
              axis,
              x1: right ? p.width - inside : outside === 0 ? foot : foot - outside,
              y1: p.height - position,
              x2: right ? p.width + outside : foot + inside,
              y2: p.height - position,
            },
      );
    }
  }
  return {
    state: 'ready',
    segments,
    policies,
    exact: false,
    length,
    placement: 'preview-axis-edges',
  };
}
