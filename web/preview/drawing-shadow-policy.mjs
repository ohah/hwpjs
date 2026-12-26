/** A parallel shadow with the values it needs, or null. The others have no known drawing. */
export function parallelShadow(paint) {
  const { shadow_type: kind, shadow } = paint ?? {};
  return kind >= 1 &&
    kind <= 4 &&
    Number.isInteger(shadow?.color) &&
    Number.isInteger(shadow.x) &&
    Number.isInteger(shadow.y)
    ? {
        color: `#${shadow.color.toString(16).padStart(6, '0')}`,
        // The kind names the corner that the shadow goes to.
        x: Math.abs(shadow.x) * (kind % 2 ? -1 : 1),
        y: Math.abs(shadow.y) * (kind > 2 ? 1 : -1),
      }
    : null;
}

/** Explicit NONE, an absent XML element or a parallel shadow, never missing metadata. */
export function drawingShadowSupported(paint) {
  return (
    paint?.shadow_type === 0 ||
    (paint?.shadow_type === null && paint.shadow_node === null) ||
    parallelShadow(paint) !== null
  );
}
