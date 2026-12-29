import { signedInt32 } from './signed-int32.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { tableVerticalReference } from './table-vertical-reference.mjs';
import { paragraphTableStart } from './paragraph-table-start.mjs';

// Resolve paragraph-flow or fixed page-relative non-overlapping reservations.
// The caller owns the current paragraph anchor and occupied content boundary.
export function reserveTableVerticalFlow(source, bounds) {
  if (!bounds) return { state: 'unavailable', error: 'InvalidTableVerticalFlow' };
  const { anchorY, occupiedBottom, height, pageTop, pageBottom, paperBottom } = bounds;
  const geometry = source?.geometry;
  const pageRelative =
    [0, 1].includes(source?.vertical_relative) && [0, 1, 2].includes(source?.vertical_alignment);
  if (
    geometry?.treat_as_character !== false ||
    (!pageRelative && (source.vertical_relative !== 2 || source.vertical_alignment !== 0)) ||
    ![true, false].includes(source.flow_with_text) ||
    typeof source.allow_overlap !== 'boolean'
  )
    return { state: 'unavailable', error: 'UnsupportedTableVerticalFlow' };
  const offset = signedInt32(geometry.vertical_offset);
  if (
    offset === null ||
    ![anchorY, occupiedBottom, height, pageTop, pageBottom].every(Number.isFinite) ||
    height <= 0 ||
    pageBottom <= pageTop ||
    anchorY < pageTop ||
    anchorY > pageBottom ||
    occupiedBottom < pageTop ||
    occupiedBottom > pageBottom ||
    !Number.isFinite(pageBottom - pageTop)
  )
    return { state: 'unavailable', error: 'InvalidTableVerticalFlow' };
  if (height > pageBottom - pageTop)
    return { state: 'unavailable', error: 'TableVerticalFlowHeightOverflow' };
  if (pageRelative) {
    const reference = tableVerticalReference(source, bounds);
    if (reference.state !== 'resolved')
      return { state: 'unavailable', error: 'InvalidTableVerticalFlow' };
    const requestedY = reference.y,
      bottom = reference.bottom;
    if (source.vertical_relative === 0 && reference.outsideBody)
      return { state: 'unavailable', error: 'UnsupportedPaperTableFlowOutsideBody' };
    if (![requestedY, bottom].every(Number.isFinite) || requestedY < pageTop || bottom > pageBottom)
      return { state: 'unavailable', error: 'TablePageAnchorOverflow' };
    // 새 단에 도착한 표는 기준 줄 때문에 다시 다음 단으로 보내지 않는다.
    const advance = bounds.anchorAdvance ?? 0;
    if (!Number.isFinite(advance) || advance < 0)
      return { state: 'unavailable', error: 'InvalidTableVerticalFlow' };
    if (
      requestedY < occupiedBottom ||
      (advance > 0 && anchorY > pageTop && requestedY < anchorY + advance)
    )
      return { state: 'next-page', requestedY, height };
    return {
      state: 'reserved',
      requestedY,
      y: requestedY,
      bottom,
      gap: requestedY - occupiedBottom,
    };
  }
  const { requestedY, y: confinedY } = paragraphTableStart(
    anchorY,
    occupiedBottom,
    pageTop,
    hwpUnitPixels(offset),
  );
  const y = source.flow_with_text ? confinedY : requestedY;
  const bottom = y + height;
  if (![requestedY, y, bottom].every(Number.isFinite))
    return { state: 'unavailable', error: 'InvalidTableVerticalFlow' };
  if (!source.flow_with_text) {
    // What is not kept in the body may reach down over the margin of the page.
    const limit = Number.isFinite(paperBottom) ? Math.max(pageBottom, paperBottom) : pageBottom;
    if (y < pageTop || bottom > limit)
      return {
        state: 'unavailable',
        error: 'UnsupportedUnconfinedTableBodyOverflow',
        requestedY,
        bottom,
        height,
      };
    if (y < occupiedBottom)
      return {
        state: 'unavailable',
        error: 'UnsupportedUnconfinedTableBackwardFlow',
        requestedY,
        occupiedBottom,
        height,
      };
  }
  if (source.flow_with_text && bottom > pageBottom) {
    // 새 단으로 옮긴 뒤에도 위쪽 간격 때문에 넘치면 캡션을 포함한 첫 묶음을 단 위에 둡니다.
    if (
      bounds.movedFirstBand === true &&
      source.has_caption === true &&
      !source.allow_overlap &&
      offset > 0 &&
      anchorY === pageTop &&
      occupiedBottom === pageTop
    )
      return { state: 'reserved', requestedY, y: pageTop, bottom: pageTop + height, gap: 0 };
    return { state: 'next-page', requestedY, height };
  }
  return { state: 'reserved', requestedY, y, bottom, gap: y - occupiedBottom };
}
