// Keep axes and legend proportional to the plot in narrow table cells.
// The same scale determines the drawing area for a stored preview PNG.
export function chartCellScale(width, height) {
  return Math.max(0.5, Math.min(1, width / 160, height / 112));
}
