import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { paintPictureBorder } from './picture-border-paint.mjs';
import { pictureQuadTransform } from './picture-quad-transform.mjs';
import { paintInlinePicture } from './picture-inline.mjs';

// 모서리는 자르기 뒤 표시할 사각형의 확정된 변환 결과를 호출자가 제공합니다.
export function paintPictureQuad(ctx, bitmap, picture, corners, origin) {
  const placement = pictureQuadTransform(corners, origin);
  if (placement.state !== 'mapped') return false;
  const border = hwp5PictureBorderPlan(picture);
  let painted;
  ctx.save();
  try {
    ctx.transform(...placement.matrix);
    // 기존 자르기 계산을 재사용하고 목적 영역은 단위 사각형으로 정규화합니다.
    painted = paintInlinePicture(
      ctx,
      bitmap,
      { picture, width: 1, height: 1 },
      0,
      0,
      border.hairline ? { state: 'none' } : border,
    );
  } finally {
    ctx.restore();
  }
  // 단위 사각형을 그림 크기로 확대하는 행렬은 가는 선의 두께에 적용하지 않습니다.
  if (painted && border.hairline) {
    const [a, b, c, d, x, y] = placement.matrix;
    paintPictureBorder(ctx, border, { width: a, height: d }, x, y, b, c);
  }
  return painted;
}
