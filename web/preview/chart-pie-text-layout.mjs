/** Room around a pie in CSS pixels at the default text size. */
const ABOVE = 4.3;
const BELOW = 2.2;
const BESIDE = 5;

/** The slices of a pie are its legend entries. */
export function chartPieLegend(primitives) {
  const pie = primitives.pie ?? primitives.pie_3d?.pie;
  return pie
    ? pie.slices.map((slice) => ({
        series_node: pie.series_node,
        color_key: slice.color_index,
        point_index: slice.index,
        text: slice.category,
      }))
    : primitives.legend;
}

export function chartPieArea(area, scale, look) {
  const beside = look.legend && look.legend.side !== 'b' && look.legend.side !== 't';
  const right = area.right - (beside && look.legend.side !== 'l' ? BESIDE * scale : 0);
  return {
    x: area.left,
    y: area.top + ABOVE * scale,
    width: right - area.left,
    height: area.bottom - area.top - (ABOVE + BELOW) * scale,
  };
}
