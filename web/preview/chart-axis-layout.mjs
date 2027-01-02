import { chartNumberText } from './chart-number-text.mjs';
import { chartPreviewTicks } from './chart-preview-ticks.mjs';
import { chartLabelWidth, shortChartLabel } from './chart-preview-legend-layout.mjs';
import { createChartValueScale } from './chart-value-scale.mjs';
import { niceChartAxis } from './chart-nice-scale.mjs';
import { chartBar3DRoom, validChartBar3D } from './chart-bar-3d-scene.mjs';

/** Distances from an axis to its labels in CSS pixels at the default size. */
const LABEL_GAP = 14.1;
const LABEL_EDGE = 0.8;
const TICK_LENGTH = 5;
/** The same in ems of the label. */
const LABEL_HALF = 0.855;
const BELOW_MIDDLE = 0.65;
const BELOW_NAMES = 0.62;
const BELOW_NUMBERS = 0.47;
const TICK_SPACING = 2;
const END_LABEL_ROOM = 3.6;
const LABEL_SHARE = 0.35;
const MINIMUM_PLOT = 24;
const MAX_CATEGORIES = 200;
/** Labels narrower than this share of their own width are thinned out. */
const LEAST_SQUEEZE = 0.6;

const refuse = (reason) => ({ state: 'unavailable', reason });
const sized = (style, scale) => ({ ...style, size: style.size * scale });

/** Ticks of the projection itself, used where no rounder axis applies. */
function sourceAxis(ticks, axis, percent) {
  const shown = chartPreviewTicks(ticks, percent);
  return shown && { ticks: shown, start: 0, end: 1, line: null, axis };
}

/**
 * Ticks for an axis of this length. start and end tell where the ends of the
 * projected data lie on the axis, as shares of its length.
 */
function valueAxis({ source, look, length, spacing, percent, headroom, stackedColumn = false }) {
  const [first, last] = [source[0], source.at(-1)];
  // Some projections keep their data away from the ends, as bubbles need room.
  const inset =
    Math.min(first.fraction, last.fraction) > 0 || Math.max(first.fraction, last.fraction) < 1;
  const slope = (last.value - first.value) / (last.fraction - first.fraction);
  const ends = inset
    ? [0, 1].map((fraction) => first.value + (fraction - first.fraction) * slope)
    : first.fraction < last.fraction
      ? [first.value, last.value]
      : [last.value, first.value];
  const fixed = look.fixed_minimum || look.fixed_maximum;
  const nice =
    look.nice &&
    first.value < last.value &&
    !(inset && fixed) &&
    niceChartAxis({
      minimum: Math.min(...ends),
      maximum: Math.max(...ends),
      fixedMinimum: look.fixed_minimum || percent,
      fixedMaximum: look.fixed_maximum || percent,
      unit: look.unit,
      length,
      spacing,
      headroom: headroom && !inset,
      minimumIntervals: stackedColumn && !inset ? 4 : 0,
    });
  if (!nice) return sourceAxis(source, look, percent);
  const reversed = first.fraction > last.fraction;
  const at = (value) => {
    const share = (value - nice.minimum) / (nice.maximum - nice.minimum);
    return reversed ? 1 - share : share;
  };
  return {
    axis: look,
    ticks: nice.ticks.map((tick) => ({
      fraction: reversed ? 1 - tick.fraction : tick.fraction,
      text: chartNumberText(tick.value, look.format, percent),
    })),
    start: at(ends[0]),
    end: at(ends[1]),
    line: at(Math.max(nice.minimum, Math.min(0, nice.maximum))),
  };
}

/** Every nth label, so that neighbors do not run into each other. */
function thinned(rows, length, room) {
  if (rows.length < 2) return rows;
  const step = Math.ceil(((rows.length - 1) * room) / length);
  return step <= 1 ? rows : rows.filter((_, i) => i % step === 0);
}

/** Refit the floor above tilted category labels only if they can all fit. */
function columnRoom(view, area, longest) {
  const straight = chartBar3DRoom(view, area);
  const { labelEm: em, categories } = view;
  if (!em || view.across || categories < 2 || longest + em <= straight.plot.width / categories)
    return straight;
  const extra = longest * Math.SQRT1_2 - em / 2;
  if (extra <= 0 || area.height - extra < MINIMUM_PLOT) return straight;
  const tilted = chartBar3DRoom(view, { ...area, height: area.height - extra });
  const step = tilted.plot.width / categories;
  if (
    tilted.plot.height < MINIMUM_PLOT ||
    step * Math.SQRT1_2 < em ||
    tilted.plot.x + step / 2 < (longest + em) * Math.SQRT1_2
  )
    return straight;
  return { ...tilted, slant: longest };
}

/** Places the axes of a chart with a value axis inside the area left for it. */
export function chartAxisLayout({ item, look, scale, measure, area, labels }) {
  const p = item.primitives;
  const axesHidden = p.axes_hidden ?? { value: false, category: false };
  // The numbers and names that take up room beside the plot.
  const hidden = labels ? axesHidden : { value: true, category: true };
  if (![p.minimum, p.maximum].every(Number.isFinite) || p.minimum >= p.maximum)
    return refuse('InvalidChartPreviewTextRange');
  const percent = p.grouping === 'percentStacked';
  const across = p.direction === 'bar';
  const numeric = p.category_ticks !== undefined;
  const valueSource =
    p.value_ticks === undefined
      ? createChartValueScale(
          [p.minimum, p.maximum],
          { orientation: { value: p.value_reversed ? 'maxMin' : 'minMax' } },
          { includeZero: false },
        ).ticks?.()
      : p.value_ticks;
  const sources = [
    valueSource,
    ...(numeric ? [p.category_ticks] : []),
    ...(p.right_value_axis ? [p.right_value_axis.ticks] : []),
  ];
  if (
    sources.some((ticks) => !chartPreviewTicks(ticks)) ||
    (p.right_value_axis && (across || numeric))
  )
    return refuse('InvalidChartPreviewTicks');

  const valueStyle = sized(look.axes.value.text, scale);
  const categoryStyle = sized(look.axes.category.text, scale);
  const rightStyle = sized((look.axes.right ?? look.axes.value).text, scale);
  const widest = (rows, style) => {
    let width = 0;
    for (const row of rows)
      if (row.text !== null) width = Math.max(width, chartLabelWidth(row.text, style, measure));
    return width;
  };
  let shortened = 0;
  const names = numeric
    ? []
    : p.categories.slice(0, MAX_CATEGORIES).map((row, i) => {
        const text = row.text === null ? null : shortChartLabel(row.text);
        if (text !== row.text) shortened++;
        const fraction = (i + 0.5) / p.categories.length;
        return { ...row, text, fraction: p.category_reversed ? 1 - fraction : fraction };
      });

  const gap = LABEL_GAP * scale;
  const sideRoom = (width) => Math.min(item.width * LABEL_SHARE, width) + gap - LABEL_EDGE * scale;
  const vertical = across ? 'category' : 'value';
  const level = across ? 'value' : 'category';
  const levelStyle = across ? valueStyle : categoryStyle;
  const levelNumbers = across || numeric;
  const onTop = p.axis_positions?.category === 't';
  const onRight = p.axis_positions?.value === 'r';
  const labelMiddle = gap + BELOW_MIDDLE * levelStyle.size;
  const levelRoom = hidden[level]
    ? 0
    : labelMiddle + (levelNumbers ? BELOW_NUMBERS : BELOW_NAMES) * levelStyle.size;
  const solid = validChartBar3D(p.bar_3d);
  const fullBox =
    solid &&
    !hidden.category &&
    !hidden.value &&
    !onTop &&
    !onRight &&
    !numeric &&
    !p.right_value_axis &&
    (p.bar_3d.series_layers?.length ?? 1) === 1 &&
    area.bottom - area.top >= levelStyle.size * 8 &&
    area.right - area.left >= levelStyle.size * 12;
  const view = solid
    ? {
        camera: p.bar_3d.camera,
        layers: p.bar_3d.series_layers?.length,
        categories: p.categories.length,
        across,
        labelEm: fullBox ? levelStyle.size : 0,
      }
    : null;
  let top =
    area.top +
    (onTop ? levelRoom : 0) +
    (!across && !hidden.value && !onTop ? LABEL_HALF * valueStyle.size : 0);
  let height = area.bottom - (onTop ? 0 : levelRoom) - top;
  if (fullBox) {
    const above = across ? levelStyle.size : scale;
    top += above;
    height -= above + (across ? levelStyle.size / 2 : 2 * scale);
  }
  let left = area.left;
  let right = area.right;
  const headroom = !percent && !p.bar_3d;

  let value = null;
  if (!across && height > 0) {
    value = valueAxis({
      source: valueSource,
      look: look.axes.value,
      length: height,
      spacing: TICK_SPACING * valueStyle.size,
      percent,
      headroom,
      stackedColumn: fullBox && p.grouping === 'stacked',
    });
  }
  let rightAxis = null;
  if (p.right_value_axis && height > 0) {
    rightAxis = valueAxis({
      source: p.right_value_axis.ticks,
      look: look.axes.right ?? look.axes.value,
      length: height,
      spacing: TICK_SPACING * rightStyle.size,
      percent: false,
      headroom: true,
    });
    right -= sideRoom(widest(rightAxis.ticks, rightStyle));
  }
  if (!hidden[vertical]) {
    const width = across ? widest(names, categoryStyle) : widest(value?.ticks ?? [], valueStyle);
    // Only the outward ticks on a flat, left value axis share this gap.
    const mark = p.major_tick_marks?.value ?? look.axes.value.tick_mark;
    const outside = !solid && !across && !onRight && mark?.value === 'out';
    const room = sideRoom(width) - (outside ? 2 * scale : 0);
    if (onRight) right -= room;
    else left += room;
    if (fullBox && !across) {
      // A second digit can use the side margin beside the floor without
      // moving all the columns to the right. Keep room for wider numbers.
      const shift = Math.min(valueStyle.size, Math.max(0, width - measure('0', valueStyle))) / 2;
      left -= shift;
      right -= shift;
    }
  }
  if (fullBox && across) left += 0.75 * categoryStyle.size;
  let levelAxis = null;
  if (levelNumbers && right > left) {
    const source = across ? valueSource : p.category_ticks;
    const axis = across ? look.axes.value : look.axes.category;
    // With depth, the last tick sits at the end of the front edge.
    // The receding edges do not contribute room for numbers.
    const frontWidth = (length) =>
      fullBox && across
        ? chartBar3DRoom(view, { x: left, y: top, width: length, height }).plot.width
        : length;
    const at = (length, room) =>
      valueAxis({
        source,
        look: axis,
        length: frontWidth(length),
        spacing: Math.max(TICK_SPACING * levelStyle.size, room),
        percent: across && percent,
        headroom,
      });
    // The last number is centered on the end of the axis. Its width depends on
    // the unit, and the unit on the length that is left.
    let width = 0;
    let room = 0;
    levelAxis = at(right - left, 0);
    for (let i = 0; !hidden[level] && i < 3; i++) {
      const next = widest(levelAxis.ticks, levelStyle);
      if (next === width) break;
      width = next;
      room = onRight
        ? 0
        : Math.max(width / 2 + END_LABEL_ROOM * scale, fullBox ? 1.5 * levelStyle.size : 0);
      if (right - left - room <= 0) break;
      levelAxis = at(right - left - room, width + levelStyle.size / 2);
    }
    right -= room;
    if (across) value = levelAxis;
  }
  const flat = { x: left, y: top, width: right - left, height };
  if (
    !Object.values(flat).every(Number.isFinite) ||
    flat.width < MINIMUM_PLOT ||
    flat.height < MINIMUM_PLOT
  )
    return refuse('ChartPreviewTextSpaceUnavailable');

  const nameWidth = across ? 1.2 * categoryStyle.size : widest(names, categoryStyle);
  const { plot, depth, slant } = view ? columnRoom(view, flat, nameWidth) : { plot: flat };
  const levelData = levelAxis ?? { start: 0, end: 1 };
  const box = (upright) => ({
    x: plot.x + plot.width * levelData.start,
    y: plot.y + plot.height * (1 - upright.end),
    width: plot.width * (levelData.end - levelData.start),
    height: plot.height * (upright.end - upright.start),
  });
  const upright = across ? { start: 0, end: 1 } : value;
  const categoryNames = numeric ? levelAxis.ticks : names;
  const slot =
    (across ? plot.height : plot.width) / Math.max(1, p.categories.length || categoryNames.length);
  const shown = slant
    ? names
    : numeric
      ? thinned(categoryNames, plot.width, nameWidth)
      : thinned(names, slot * (names.length - 1), nameWidth * (across ? 1 : LEAST_SQUEEZE));
  const step = shown.length < names.length ? Math.ceil(names.length / shown.length) : 1;
  const labelled = (axis, style) =>
    thinned(
      axis.ticks,
      across ? plot.width : plot.height,
      across ? widest(axis.ticks, style) + style.size / 2 : 1.2 * style.size,
    );
  const tickLabels = hidden.value ? [] : labelled(value, valueStyle);
  const rightLabels = rightAxis ? labelled(rightAxis, rightStyle) : null;
  const crossing = value.line ?? p.category_axis_fraction ?? 0;
  return {
    state: 'ready',
    plot,
    data: box(upright),
    ...(rightAxis
      ? { right_data: box(rightAxis), right_ticks: rightAxis.ticks, right_tick_labels: rightLabels }
      : {}),
    ticks: axesHidden.value ? [] : value.ticks,
    tick_labels: tickLabels,
    grid: {
      value: look.axes.value.gridlines ? value.ticks : [],
      category: look.axes.category.gridlines && numeric ? levelAxis.ticks : [],
    },
    categories: hidden.category ? [] : shown,
    ...(slant ? { diagonal_label_width: slant } : {}),
    category_slot: across ? slot : slot * step,
    category_boundaries: numeric
      ? levelAxis.ticks
      : Array.from({ length: p.categories.length + 1 }, (_, i) => ({
          fraction: i / p.categories.length,
        })),
    category_axis_fraction: crossing,
    value_axis_fraction: numeric ? (levelAxis.line ?? 0) : 0,
    axes_hidden: axesHidden,
    ...(p.axis_positions ? { axis_positions: p.axis_positions } : {}),
    direction: p.direction,
    ...(depth ? { depth } : {}),
    label_gap: gap,
    label_middle: labelMiddle,
    tick_length: TICK_LENGTH * scale,
    styles: { value: valueStyle, category: categoryStyle, right: rightStyle },
    shortened,
    tick_labels_omitted:
      (axesHidden.value ? 0 : value.ticks.length - tickLabels.length) +
      (rightAxis ? rightAxis.ticks.length - rightLabels.length : 0),
    category_omitted:
      axesHidden.category || numeric
        ? 0
        : p.categories.length - (hidden.category ? 0 : shown.length),
  };
}
