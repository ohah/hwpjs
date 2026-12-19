import { paintRadialCellFill } from './table-radial-fill.mjs';
import { paintDrawingFill } from './drawing-fill-paint.mjs';
import { paintTableImageFill } from './table-image-fill.mjs';
export function paintTableBackground(ctx, box, fill, scrollTop, bitmap, createCanvas) {
  if (fill?.state === 'radial_gradient') return paintRadialCellFill(ctx, box, fill, scrollTop);
  return fill?.state === 'image'
    ? paintTableImageFill(ctx, bitmap, box, fill, scrollTop)
    : paintDrawingFill(ctx, { rectangle: box, fill }, scrollTop, createCanvas);
}
