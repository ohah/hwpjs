import { chartStockPrimitives } from './chart-stock-primitives.mjs';
import { validChartStock } from './chart-stock-paint.mjs';

const warnings = new Set([
  'PreviewStockEndpoints',
  'SourceStylesNotApplied',
  'PreviewDefaultStockGap',
  'PreviewDefaultBlankPolicy',
  'PreviewGapBlanks',
  'SourceMarkersNotApplied',
  'PreviewDefaultMarkerSize',
  'PreviewMarkerGeometry',
  'PreviewAutoMarkerSymbol',
]);

function qualifiedStock(display) {
  const plot = display?.plots?.length === 1 ? display.plots[0] : null;
  const settings = display?.plot_settings?.[0]?.stock;
  if (plot?.kind !== 'stockChart' || settings?.high_low_node == null) return null;
  const expected = chartStockPrimitives(display, plot.node);
  const { stock, categories } = expected;
  if (
    expected.state !== 'ready' ||
    expected.warnings.some((warning) => !warnings.has(warning)) ||
    expected.axes_hidden.category !== false ||
    expected.axes_hidden.value !== false ||
    !validChartStock(stock) ||
    !categories.length ||
    stock.high_low.length !== categories.length ||
    stock.bodies.length !== (settings.up_down_node === null ? 0 : categories.length)
  )
    return null;
  return expected;
}

export function supportedPrintStockResource(display) {
  return qualifiedStock(display) !== null;
}

export function supportedPrintStock(primitives, display) {
  const expected = qualifiedStock(display);
  // Treat range lines, ordered endpoints, bodies and series markers as a
  // single projection of the settled source.
  return expected !== null && JSON.stringify(primitives) === JSON.stringify(expected);
}
