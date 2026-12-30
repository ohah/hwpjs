import { hwpUnitPixels } from './hwp-units.mjs';
import { arrowReferenceDimensions } from './arrow-reference-dimensions.mjs';
import { lineStrokeParts } from './line-strokes.mjs';
// Explicit reference-rendering plan, independent of document editing rights.
export function decoratedLinePlan(geometry, source) {
  const attr = source?.attributes;
  const fail = (error) => ({ state: 'unavailable', error });
  if (!geometry || !source || source.sourceOnly !== true || geometry.node !== source.node || !attr)
    return fail('LineSourceBindingMismatch');
  if (
    !['FLAT', 'ROUND'].includes(attr.endCap) ||
    attr.outlineStyle !== 'NORMAL' ||
    attr.alpha !== '0'
  )
    return fail('UnsupportedDecoratedLineStyle');
  if (
    typeof attr.color !== 'string' ||
    !/^#[0-9a-fA-F]{6}$/.test(attr.color) ||
    typeof attr.width !== 'string' ||
    !/^\+?[0-9]+$/.test(attr.width.trim())
  )
    return fail('InvalidDecoratedLineStroke');
  const rawWidth = Number(attr.width);
  if (!Number.isSafeInteger(rawWidth) || rawWidth > 0xffffffff)
    return fail('UnsupportedDecoratedLineWidth');
  if (
    !Array.isArray(geometry.endpoints) ||
    geometry.endpoints.length !== 2 ||
    !geometry.endpoints.every((p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite))
  )
    return fail('InvalidDecoratedLineEndpoints');
  const endpoints = geometry.endpoints.map((p) => p.map(hwpUnitPixels));
  const length = Math.hypot(endpoints[1][0] - endpoints[0][0], endpoints[1][1] - endpoints[0][1]);
  if (!Number.isFinite(length) || length <= 0) return fail('DegenerateDecoratedLine');
  // A line without a width is still drawn, as thin as the outline of a shape without one.
  // In paired Hancom PDFs these filled squares straddle the two endpoints.
  // At 1440 dpi their side measured 117 to 118 pixels on both axes.
  const squareSide = hwpUnitPixels(588);
  const pairedBoxes =
    rawWidth === 0 &&
    attr.style === 'SOLID' &&
    attr.endCap === 'FLAT' &&
    ['head', 'tail'].every(
      (side) =>
        attr[side + 'Style'] === 'EMPTY_BOX' &&
        attr[side + 'Sz'] === 'SMALL_SMALL' &&
        ['1', 'true'].includes(attr[side + 'fill']),
    ) &&
    length > squareSide &&
    endpoints[0].some((v, i) => v === endpoints[1][i]);
  const width = pairedBoxes ? hwpUnitPixels(12) : rawWidth === 0 ? 0.5 : hwpUnitPixels(rawWidth),
    arrows = [];
  const parts = lineStrokeParts(attr.style, width);
  if (!parts) return fail('UnsupportedDecoratedLineStyle');
  for (const [side, index] of [
    ['head', 0],
    ['tail', 1],
  ]) {
    const style = attr[`${side}Style`];
    if (style === 'NORMAL') continue;
    if (!['ARROW', 'SPEAR', 'CONCAVE_ARROW', 'EMPTY_BOX'].includes(style))
      return fail('UnsupportedArrowStyle');
    const rawFill = attr[`${side}fill`];
    if (!['0', '1', 'false', 'true'].includes(rawFill)) return fail('UnsupportedArrowFill');
    // Hancom Viewer PDF paths at 600 dpi measure 48 units for the small
    // triangle and 96 for the medium concave tip. Keep this to measured styles.
    const size = attr[side + 'Sz'];
    const units =
      style === 'ARROW' && size === 'SMALL_SMALL' && [33, 34, 113].includes(rawWidth)
        ? 576
        : style === 'CONCAVE_ARROW' && rawWidth === 42 && size === 'MEDIUM_MEDIUM'
          ? 1152
          : 0;
    const sideLength = hwpUnitPixels(units);
    const measured =
      units > 0 &&
      length > sideLength &&
      attr.style === 'SOLID' &&
      attr.endCap === 'FLAT' &&
      (rawFill === '1' || rawFill === 'true') &&
      attr[(index === 0 ? 'tail' : 'head') + 'Style'] === 'NORMAL';
    const dimensions = measured
      ? { length: sideLength, width: sideLength }
      : pairedBoxes
        ? { length: squareSide, width: squareSide }
        : arrowReferenceDimensions(width, length, attr[`${side}Sz`]);
    if (!dimensions) return fail('UnsupportedArrowSize');
    arrows.push({
      style,
      tip: pairedBoxes
        ? endpoints[index].map(
            (v, i) => v + (Math.sign(v - endpoints[1 - index][i]) * squareSide) / 2,
          )
        : endpoints[index],
      direction: [
        endpoints[index][0] - endpoints[1 - index][0],
        endpoints[index][1] - endpoints[1 - index][1],
      ],
      length: dimensions.length,
      width: dimensions.width,
      fill: rawFill === '1' || rawFill === 'true',
      ...(measured && { outline: true }),
    });
  }
  return {
    state: 'planned',
    policy: 'rhwp_reference',
    endpoints,
    color: parseInt(attr.color.slice(1), 16),
    strokeWidth: width,
    ...(attr.style !== 'SOLID' && { parts }),
    arrows,
  };
}
