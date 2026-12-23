import { drawingCollisionPolicy } from './drawing-collision-policy.mjs';
import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';

// 본문 어울림에 필요한 추가 조건만 소유합니다. 공통 도형/paint 검사는 호출자 책임입니다.
export function drawingWrapPagePolicyError(source, placement, grouped, allowRestricted = false) {
  if (
    ![0, 1].includes(placement?.flow?.text_wrap) ||
    grouped ||
    !drawingAxisGeometry(source) ||
    source.caption !== null ||
    placement.position?.relations?.[2] !== 0
  )
    return 'UnsupportedDrawingPageWrap';
  if (placement.flow.text_wrap === 0) {
    if (![0, 1, 2, 3].includes(placement.flow.text_flow)) return 'UnsupportedDrawingPageWrap';
    if (restrictsToBody(placement.position) && typeof placement.position?.flags?.[2] === 'boolean')
      return null;
  }
  if (
    allowRestricted &&
    source === placement &&
    drawingCollisionPolicy(source).state === 'selected'
  )
    return null;
  if (typeof placement.position?.flags?.[1] !== 'boolean' || restrictsToBody(placement.position))
    return 'UnsupportedDrawingFlowWithText';
  if (placement.position?.flags?.[2] !== true) return 'UnsupportedDrawingOverlapPolicy';
  return null;
}
