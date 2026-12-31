import {
  choiceCaptionOutside,
  choiceCaptionText,
  sourceChoiceMetrics,
} from './form-face-geometry.mjs';
// Source-sized inline checkbox/caption. Font raster equivalence remains external.
import { paintCheckBoxProxy } from './checkbox-proxy-paint.mjs';
import { fillPageText } from './page-text-layer.mjs';
function paintIndicator(ctx, checkBox, x, y, size) {
  const side = size - 1;
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#808080';
  ctx.strokeRect(x + 0.5, y + 0.5, side, side);
  if (checkBox.state !== 'CHECKED') return;
  const unit = (side - 2) / 12,
    left = x + 1.5,
    top = y + 1.5;
  ctx.strokeStyle = checkBox.foreColor;
  ctx.lineWidth = 2.4 * unit;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(left + unit, top + 4.8 * unit);
  ctx.lineTo(left + 4.8 * unit, top + 8.4 * unit);
  ctx.lineTo(left + 10.8 * unit, top + 1.2 * unit);
  ctx.stroke();
}

export function paintSourceCheckBox(ctx, box, scrollTop) {
  const { checkBox, font } = box,
    y = box.y - scrollTop;
  ctx.save();
  try {
    ctx.beginPath();
    ctx.rect(box.x, y, box.width, box.height);
    ctx.clip();
    if (checkBox.backStyle === 'OPAQUE') {
      ctx.fillStyle = checkBox.backColor;
      ctx.fillRect(box.x, y, box.width, box.height);
    }
    const {
      size,
      captionX: x,
      tick,
    } = sourceChoiceMetrics(
      checkBox,
      box.fontHeight ?? box.form?.fontHeight,
      box.width,
      box.height,
    );
    if (tick) paintIndicator(ctx, checkBox, box.x, y + (box.height - size) / 2, size);
    else
      paintCheckBoxProxy(
        ctx,
        {
          ...box,
          y: box.y + (box.height - size) / 2,
          width: size,
          height: size,
          foreground: checkBox.foreColor,
          background: checkBox.backStyle === 'OPAQUE' ? checkBox.backColor : null,
        },
        scrollTop,
      );
    ctx.font = font;
    ctx.textBaseline = 'middle';
    ctx.fillStyle = checkBox.foreColor;
    const label = choiceCaptionText(checkBox.caption);
    if (label && !choiceCaptionOutside(ctx, label, x, box.width))
      fillPageText(ctx, label, box.x + x, y + box.height / 2);
  } finally {
    ctx.restore();
  }
}
