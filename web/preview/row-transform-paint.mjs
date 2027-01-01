import { inverseAffine } from './affine-point-geometry.mjs';
import { pageVisibleRectangle } from './page-visible-rectangle.mjs';

// 기존 그리기 함수는 이미 scrollTop을 뺀 좌표를 사용합니다.
export function paintRowTransform(ctx, row, scrollTop, paint) {
  if (!Number.isFinite(scrollTop) || typeof paint !== 'function') return false;
  const clip = row.pageClip;
  if (clip !== undefined && pageVisibleRectangle(clip, clip).state !== 'visible') return false;
  if (row.transform === undefined && clip === undefined) {
    paint();
    return true;
  }
  if (row.transform !== undefined && !inverseAffine(row.transform)) return false;
  ctx.save();
  try {
    if (clip !== undefined) {
      ctx.beginPath();
      ctx.rect(clip.x, clip.y - scrollTop, clip.width, clip.height);
      ctx.clip();
    }
    if (row.transform !== undefined) {
      ctx.translate(0, -scrollTop);
      ctx.transform(...row.transform);
      ctx.translate(0, scrollTop);
    }
    paint();
  } finally {
    ctx.restore();
  }
  return true;
}

// The sheet and direct print canvases can antialias a fractional clip differently.
// Round both edges in backing pixels so adjacent cells share the same cut.
export function printCellPictureClip(clip, scrollTop, matrix) {
  if (!matrix || matrix.b !== 0 || matrix.c !== 0) return clip;
  const { a, d, e, f } = matrix;
  if (!(a > 0 && d > 0) || ![a, d, e, f, scrollTop].every(Number.isFinite)) return clip;
  const edgeX = (x) => (Math.round(a * x + e) - e) / a;
  const edgeY = (y) => (Math.round(d * (y - scrollTop) + f) - f) / d + scrollTop;
  const x = edgeX(clip.x);
  const y = edgeY(clip.y);
  const width = edgeX(clip.x + clip.width) - x;
  const height = edgeY(clip.y + clip.height) - y;
  return width > 0 && height > 0 ? { x, y, width, height } : clip;
}
