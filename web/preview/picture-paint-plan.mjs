import { hwpUnitPixels } from './hwp-units.mjs';
import { pictureQuadTransform } from './picture-quad-transform.mjs';
import { hwp5PictureBorderPlan } from './hwp5-picture-border-plan.mjs';
import { hwp5PictureShadowPlan } from './hwp5-picture-shadow-plan.mjs';
import { rotatedPicturePlan } from './rotated-picture-plan.mjs';
import { hasPictureSourceErrors } from './picture-source-validation.mjs';

function uprightPicture(corners) {
  const [width, height] = [0, 1].map((axis) => {
    const values = corners.map((corner) => corner[axis]);
    return Math.max(...values) - Math.min(...values);
  });
  return {
    state: 'quad',
    corners: [
      [0, 0],
      [width, 0],
      [width, height],
      [0, height],
    ],
    width: hwpUnitPixels(width),
    height: hwpUnitPixels(height),
  };
}

export function picturePaintPlan(picture) {
  if (picture.paintError != null)
    return { state: 'unsupported_transform', error: picture.paintError };
  const border = hwp5PictureBorderPlan(picture);
  if (border.state === 'unavailable')
    return { state: 'unsupported_transform', error: border.error };
  const shadow = hwp5PictureShadowPlan(picture);
  if (shadow.state === 'unavailable')
    return { state: 'unsupported_transform', error: shadow.error };
  // A geometry-only fast path must not drop an unhandled image reversal.
  const transform = picture.transform;
  if (transform?.reverse === true && picture.bitmapTone !== 'invertedGrayscale601')
    return { state: 'unsupported_transform' };
  if (transform?.identity === true && (transform.angle === undefined || transform.angle === 0))
    return { state: 'plain' };
  if (
    !transform ||
    (transform.reverse !== false &&
      transform.reverse !== true &&
      !(transform.reverse === null && transform.reverseApplicable === false)) ||
    !Array.isArray(transform.flip) ||
    transform.flip.length !== 2 ||
    !Array.from(transform.flip).every((value) => value === false) ||
    transform.unknownMatrixNodes !== 0
  )
    return { state: 'unsupported_transform' };
  if (border.state === 'none' && shadow.state === 'none' && uprightQuarterTurn(picture))
    return { state: 'plain' };
  if (transform.angle !== 0)
    return border.state === 'none' && shadow.state === 'none'
      ? (rotatedPicturePlan(picture) ?? { state: 'unsupported_transform' })
      : { state: 'unsupported_transform' };
  const mapped = pictureQuadTransform(picture.renderingCorners);
  if (mapped.state !== 'mapped') return { state: 'unsupported_transform' };
  const [a, b, c, d, e, f] = mapped.matrix;
  // A size pulled past the other side is stored below zero. The picture is not mirrored by that.
  if (b === 0 && c === 0 && a * d < 0) return uprightPicture(picture.renderingCorners);
  // Preserve zero-angle matrix residuals only within the same integer source
  // frame contract used for rotated images. Do not erase them by snapping.
  if (b !== 0 || c !== 0 || a <= 0 || d <= 0) return { state: 'unsupported_transform' };
  if (e !== 0 || f !== 0)
    return border.state === 'none' && shadow.state === 'none'
      ? (rotatedPicturePlan(picture) ?? { state: 'unsupported_transform' })
      : { state: 'unsupported_transform' };
  return { state: 'quad', corners: picture.renderingCorners, width: a, height: d };
}

// 회전각이 남아 있어도 원본의 회전 행렬이 항등이면 그림은 똑바로 서 있습니다.
// 한컴에서 확인한 독립 그림에 한해, 현재 크기와 중심이 바깥 틀을 가리킬 때만 적용합니다.
function uprightQuarterTurn(picture) {
  const { imageSource, geometry: g, transform, owner, crop } = picture;
  const hwp5 = picture.source != null && imageSource == null;
  const turn = hwp5 ? transform.quarterTurn : imageSource?.quarterTurn;
  if (
    turn?.rotateImage !== true ||
    turn.angle !== transform.angle ||
    ![90, 270].includes(turn.angle) ||
    (hwp5
      ? transform.unknownComponentAttributes !== 0x80000 ||
        picture.flow?.textWrap !== 1 ||
        picture.recordNode !== picture.source.picture_node ||
        picture.pictureNode !== picture.source.component_node
      : imageSource.state !== 'observed' ||
        imageSource.borderState !== 'absent' ||
        !['absent', 'empty'].includes(imageSource.effectsState) ||
        imageSource.unknownAttributes !== 0) ||
    hasPictureSourceErrors(picture) ||
    !owner ||
    owner.anchorNode !== picture.pictureNode ||
    owner.paragraph !== picture.paragraph ||
    owner.anchorUnit !== picture.anchorUnit ||
    g?.treatAsCharacter !== false ||
    g.widthRelative !== 4 ||
    g.heightRelative !== 2 ||
    ![g.width, g.height].every((n) => Number.isInteger(n) && n > 0 && n <= 0xffffffff) ||
    turn.current?.[0] !== g.height ||
    turn.current[1] !== g.width ||
    turn.center?.[0] * 2 !== g.width ||
    turn.center[1] * 2 !== g.height
  )
    return false;
  const same = (ary, expected) =>
    Array.isArray(ary) && ary.length === expected.length && expected.every((v, i) => v === ary[i]);
  const size = crop?.imageDimensions;
  if (
    !Array.isArray(size) ||
    size.length !== 2 ||
    !Array.from(size).every((n) => Number.isInteger(n) && n > 0) ||
    !same(crop.clip, [0, size[0], 0, size[1]])
  )
    return false;
  const matrices = transform.matrices;
  if (!Array.isArray(matrices) || matrices.length !== 3) return false;
  const [move, scale, rotate] = matrices;
  const unit = [1, 0, 0, 0, 1, 0];
  const x = scale?.values?.[0],
    y = scale?.values?.[4];
  if (
    move?.kind !== 'translation' ||
    !same(move.values, unit) ||
    rotate?.kind !== 'rotation' ||
    !same(rotate.values, unit) ||
    scale?.kind !== 'scale' ||
    !same(scale.values, [x, 0, 0, 0, y, 0]) ||
    ![x, y].every((v) => Number.isFinite(v) && v > 0)
  )
    return false;
  const quad = pictureQuadTransform(picture.renderingCorners);
  if (quad.state !== 'mapped') return false;
  const [a, b, c, d, e, f] = quad.matrix;
  return a > 0 && d > 0 && b === 0 && c === 0 && e === 0 && f === 0;
}
