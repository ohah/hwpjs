import { chartBubblePrimitives } from './chart-bubble-primitives.mjs';
import { validChartFamily } from './chart-family-paint.mjs';

function qualifiedBubble(display) {
  const plot = display?.plots?.length === 1 ? display.plots[0] : null;
  const settings = display?.plot_settings?.[0];
  if (
    plot?.kind !== 'bubbleChart' ||
    settings?.bubble_3d?.value !== false ||
    settings.show_negative_bubbles?.value !== false ||
    settings.vary_colors?.value !== false ||
    display.axes?.length !== 2 ||
    !['b', 'l'].every((position) =>
      display.axes.some(
        (axis) =>
          axis.kind === 'valAx' &&
          axis.position?.value === position &&
          axis.scaling?.orientation?.value === 'minMax' &&
          axis.scaling.minimum === null &&
          axis.scaling.maximum === null &&
          axis.scaling.log_base === null,
      ),
    )
  )
    return null;
  const expected = chartBubblePrimitives(display, plot.node);
  return expected.state === 'ready' &&
    expected.missing_triples === 0 &&
    expected.axes_hidden.value === false &&
    expected.axes_hidden.category === false &&
    expected.family_geometry.circles.length > 0
    ? expected
    : null;
}

export function supportedPrintBubbleResource(display) {
  return qualifiedBubble(display) !== null;
}

export function supportedPrintBubble(primitives, display) {
  const expected = qualifiedBubble(display);
  if (expected === null) return false;
  const geometry = primitives.family_geometry;
  if (
    !validChartFamily(geometry) ||
    !geometry.circles.every(
      ({ x, y, radius, size, sphere }) =>
        size > 0 &&
        sphere === false &&
        radius > 0 &&
        x - radius >= 0 &&
        x + radius <= 1 &&
        y - radius >= 0 &&
        y + radius <= 1,
    )
  )
    return false;
  // Bind the settled layer to the complete source projection, including
  // zero-size triples, axis padding and the order of overlapping circles.
  return JSON.stringify(primitives) === JSON.stringify(expected);
}
