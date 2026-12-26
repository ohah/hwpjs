import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { drawingRotatedGeometry } from './drawing-rotated-geometry.mjs';
import { drawingScaledGeometry } from './drawing-scaled-geometry.mjs';
import { drawingWrapPagePolicyError } from './drawing-wrap-page-policy.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';
import { drawingCollisionPolicy } from './drawing-collision-policy.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';

export function drawingPagePolicyError(
  source,
  placement,
  grouped,
  fill,
  allowRestricted = false,
  allowWrap = false,
  allowBehind = false,
) {
  if (
    !grouped &&
    !(
      drawingAxisGeometry(source) ||
      drawingRotatedGeometry(source) ||
      drawingScaledGeometry(source)
    )
  )
    return 'UnsupportedDrawingPageGeometry';
  if (
    !grouped &&
    fill !== 'none' &&
    !(
      drawingAxisGeometry(source) ||
      drawingScaledGeometry(source) ||
      drawingRotatedGeometry(source)
    )
  )
    return 'UnsupportedDrawingPageFill';
  if (!drawingShadowSupported(source.paint)) return 'UnsupportedDrawingPageShadow';
  if (!grouped && placement.geometry?.treat_as_character === true) return null;
  if ([0, 1].includes(placement.flow?.text_wrap)) {
    return allowWrap
      ? drawingWrapPagePolicyError(source, placement, grouped, allowRestricted)
      : 'UnsupportedDrawingPageWrap';
  } else if (placement.flow?.text_wrap === 2) {
    if (
      allowBehind !== true ||
      grouped ||
      !drawingAxisGeometry(source) ||
      source.group_context !== null ||
      source.caption !== null ||
      source.geometry?.treat_as_character !== false
    )
      return 'UnsupportedDrawingPageWrap';
  } else if (placement.flow?.text_wrap !== 3) return 'UnsupportedDrawingPageWrap';
  if (allowRestricted && !grouped && drawingCollisionPolicy(source).state === 'selected')
    return null;
  if (typeof placement.position?.flags?.[1] !== 'boolean' || restrictsToBody(placement.position))
    return 'UnsupportedDrawingFlowWithText';
  if (placement.position?.flags?.[2] !== true) return 'UnsupportedDrawingOverlapPolicy';
  return null;
}
