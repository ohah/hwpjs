import { validChartMarker } from './chart-marker-policy.mjs';
/** Basic source-selected marker geometry; fill/line styling remains preview policy. */
export function paintChartMarker(ctx, marker, x, y) {
  if (!validChartMarker(marker)) throw Error('InvalidChartMarker');
  if (![x, y].every(Number.isFinite)) throw Error('InvalidChartMarkerCoordinate');
  // Open shapes are drawn a little smaller, as their strokes add to them.
  const open = ['plus', 'x', 'star', 'dash'].includes(marker.symbol);
  const r = open ? marker.radius * 0.9 : marker.radius;
  if (marker.symbol === 'none') return;
  ctx.beginPath();
  if (['circle', 'dot'].includes(marker.symbol)) {
    ctx.arc(x, y, marker.symbol === 'dot' ? r / 2 : r, 0, 2 * Math.PI);
    ctx.fill();
    return;
  }
  if (marker.symbol === 'square') {
    ctx.rect(x - r, y - r, 2 * r, 2 * r);
    ctx.fill();
    return;
  }
  if (open) {
    ctx.lineWidth = 1;
    if (marker.symbol === 'x' || marker.symbol === 'star') {
      ctx.moveTo(x - r, y - r);
      ctx.lineTo(x + r, y + r);
      ctx.moveTo(x - r, y + r);
      ctx.lineTo(x + r, y - r);
      if (marker.symbol === 'star') {
        ctx.moveTo(x, y - r);
        ctx.lineTo(x, y + r);
      }
    } else {
      ctx.moveTo(x - r, y);
      ctx.lineTo(x + r, y);
      if (marker.symbol === 'plus') {
        ctx.moveTo(x, y - r);
        ctx.lineTo(x, y + r);
      }
    }
    ctx.stroke();
    return;
  }
  ctx.moveTo(x, y - r);
  if (marker.symbol === 'diamond') {
    ctx.lineTo(x + r, y);
    ctx.lineTo(x, y + r);
    ctx.lineTo(x - r, y);
  } else {
    ctx.lineTo(x + r, y + r);
    ctx.lineTo(x - r, y + r);
  }
  ctx.closePath();
  ctx.fill();
}
