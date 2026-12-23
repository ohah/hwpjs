import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { drawingScaledGeometry } from './drawing-scaled-geometry.mjs';
import { restrictsToBody } from './object-body-restriction.mjs';

export function drawingNeedsCollision(source) {
  return (
    source?.geometry?.treat_as_character !== true &&
    (restrictsToBody(source?.position) || source?.position?.flags?.[2] === false)
  );
}

// Position flags keep body restriction and object overlap as independent values.
export function drawingCollisionPolicy(source) {
  const fail = () => ({ state: 'unavailable', error: 'UnsupportedRestrictedDrawingLayout' });
  if (
    !source ||
    source.group_context !== null ||
    source.caption != null ||
    !(source.hwpxPolygon === true || drawingAxisGeometry(source) || drawingScaledGeometry(source))
  )
    return fail();
  const restrictToBody = restrictsToBody(source.position),
    allowOverlap = source.position?.flags?.[2];
  if (
    typeof source.position?.flags?.[1] !== 'boolean' ||
    typeof allowOverlap !== 'boolean' ||
    !drawingNeedsCollision(source)
  )
    return fail();
  return { state: 'selected', restrictToBody, allowOverlap };
}
