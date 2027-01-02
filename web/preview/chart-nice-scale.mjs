/** Axis ends and major units, chosen from the length of the axis on the page. */
const HEADROOM = 0.05;
const MAX_TICKS = 200;
/** Data that stays within this share of its largest value leaves out zero. */
const NARROW_SHARE = 1 / 6;
const NEARLY = 1e-9;

function unitAtLeast(size) {
  const power = 10 ** Math.floor(Math.log10(size));
  return power * [1, 2, 5, 10].find((step) => step * power >= size * (1 - NEARLY));
}

/** Digits after the point that a number needs, up to twelve that count. */
function digitsOf(value) {
  const [digits, exponent] = value.toExponential(11).split('e');
  return Math.max(
    0,
    digits.replace(/\.?0+$/, '').replace(/^-?\d\.?/, '').length - Number(exponent),
  );
}

/**
 * minimum and maximum are the ends of the data, or of the axis when fixed.
 * spacing is the least distance between two ticks. Returns null when the
 * numbers are too close together to tell their ticks apart.
 */
export function niceChartAxis({
  minimum,
  maximum,
  fixedMinimum = false,
  fixedMaximum = false,
  unit = null,
  length,
  spacing,
  headroom = true,
  minimumIntervals = 0,
}) {
  if (![minimum, maximum, length, spacing].every(Number.isFinite)) return null;
  if (minimum >= maximum || length <= 0 || spacing <= 0) return null;
  const span = maximum - minimum;
  const room = headroom ? span * HEADROOM : 0;
  const narrow = minimum > 0 && span / maximum <= NARROW_SHARE;
  const low = fixedMinimum
    ? minimum
    : minimum < 0
      ? minimum - room
      : narrow
        ? Math.max(0, minimum - span / 2)
        : 0;
  const reach = maximum - Math.min(minimum, fixedMinimum || narrow ? minimum : 0);
  const high = fixedMaximum
    ? maximum
    : maximum <= 0
      ? 0
      : maximum + (headroom ? reach * HEADROOM : 0);
  if (!(high > low) || !Number.isFinite(high - low)) return null;

  const ends = (step) => {
    const first = fixedMinimum ? low : Math.floor(low / step + NEARLY) * step;
    const last = fixedMaximum ? high : Math.ceil(high / step - NEARLY) * step;
    return { first, last, count: (last - first) / step };
  };
  let step = unit !== null && ends(unit).count <= MAX_TICKS ? unit : 0;
  if (!step) {
    step = unitAtLeast(((high - low) * spacing) / length);
    // One interval always fits. Rounding the ends outward can add intervals.
    for (let i = 0; i < 12 && Math.ceil(ends(step).count - NEARLY) > 1; i++) {
      if (ends(step).count * spacing <= length * (1 + NEARLY)) break;
      step = unitAtLeast(step * (1 + 1e-6));
    }
  }
  const { first, last: end, count: intervals } = ends(step);
  // Leave a full top interval for stacked columns when the axis has room.
  // A step or endpoint supplied by the document takes precedence.
  const extend =
    !fixedMinimum &&
    !fixedMaximum &&
    unit === null &&
    first === 0 &&
    Number.isInteger(minimumIntervals) &&
    minimumIntervals < MAX_TICKS &&
    minimumIntervals > intervals + NEARLY &&
    minimumIntervals * spacing <= length &&
    Number.isFinite(minimumIntervals * step);
  const count = extend ? minimumIntervals : intervals;
  const last = extend ? count * step : end;
  if (!Number.isFinite(count) || first + step === first || !(last > first)) return null;
  const digits = Math.min(20, Math.max(digitsOf(step), digitsOf(first)));
  const ticks = [];
  for (let i = 0; i <= Math.floor(count + NEARLY); i++) {
    const value = first + i * step;
    ticks.push({
      // Adding zero turns a negative zero into a plain one.
      value: (digits < 20 ? Number(value.toFixed(digits)) : value) + 0,
      fraction: Math.min(1, (value - first) / (last - first)),
    });
  }
  return { minimum: first, maximum: last, unit: step, ticks };
}
