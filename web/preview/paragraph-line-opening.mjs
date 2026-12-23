import { measureAutomaticNumberPrefix } from './automatic-number-prefix.mjs';
import { paragraphLineGeometry } from './paragraph-geometry.mjs';
import { paragraphMarkerPlan } from './paragraph-marker.mjs';
import { firstLineUnit } from './paragraph-slice.mjs';

/**
 * 그림이나 표를 피해 놓는 줄이 시작하는 자리와, 그 줄 앞에 붙는 머리표나 번호.
 * 정렬은 남는 자리를 나눈 뒤에 정하므로 여기서는 왼쪽에서 시작하는 자리만 준다.
 */
export function paragraphLineOpening(paragraph, unit, width, measure) {
  const marker = paragraphMarkerPlan(paragraph, width, measure);
  const firstLine = unit === firstLineUnit(paragraph);
  const { x, width: available } = marker
    ? firstLine
      ? marker.first
      : marker.following
    : paragraphLineGeometry({ ...paragraph.paragraphShape, alignment: 0 }, width, 0, firstLine);
  return {
    x,
    width: available,
    numberPrefix:
      (firstLine && marker?.prefix) || measureAutomaticNumberPrefix(paragraph, unit, measure),
  };
}
