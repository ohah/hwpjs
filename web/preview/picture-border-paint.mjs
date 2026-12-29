import { hwpUnitPixels } from './hwp-units.mjs';
import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { rgbCss } from './rgb-css.mjs';

export function pictureBorderPlan(picture) {
  const image = picture?.imageSource;
  if (
    !picture?.source &&
    image?.state === 'observed' &&
    image.borderState === 'hairline' &&
    (image.effectsState === 'absent' || image.effectsState === 'empty')
  ) {
    const color = rgbCss(image.hairlineRgb);
    if (color) return { state: 'solid', color, hairline: true, width: 12 };
  }
  return hwp5PictureBorderPlan(picture);
}

export function paintPictureBorder(ctx, plan, item, x, y, dy = 0, dx = 0) {
  if (plan.state === 'none') return;
  ctx.save();
  try {
    ctx.translate(x, y);
    const width = plan.hairline ? item.width : plan.rectangleWidth;
    const height = plan.hairline ? item.height : plan.rectangleHeight;
    if (!plan.hairline) ctx.scale(item.width / width, item.height / height);
    ctx.strokeStyle = plan.color;
    ctx.lineWidth = plan.hairline ? hwpUnitPixels(plan.width) : plan.width;
    ctx.lineJoin = plan.hairline ? 'round' : 'miter';
    ctx.miterLimit = 10;
    ctx.setLineDash([]);
    if (plan.hairline && (dy || dx)) {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(width, dy);
      ctx.lineTo(width + dx, dy + height);
      ctx.lineTo(dx, height);
      ctx.closePath();
      ctx.stroke();
    } else ctx.strokeRect(0, 0, width, height);
  } finally {
    ctx.restore();
  }
}
