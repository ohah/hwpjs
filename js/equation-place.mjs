const uint = (value, limit = 0xffffffff) =>
  Number.isInteger(value) && !Object.is(value, -0) && value >= 0 && value <= limit;
const signed = (value) => Number.isInteger(value) && value >= -0x80000000 && value <= 0x7fffffff;

/** Nonnegative left and right HWPUNIT16 values. Older engines omit the pair. */
export function validInlineEquationMargins(values) {
  return (
    Array.isArray(values) &&
    values.length === 2 &&
    uint(values[0], 0x7fff) &&
    uint(values[1], 0x7fff)
  );
}

/** Where the body holds a formula that is not in a line of its text. */
export function validEquationPlace(place) {
  return (
    signed(place?.x) &&
    signed(place.y) &&
    signed(place.order) &&
    // Beside the text, between two lines, behind the text or in front of it.
    uint(place.wrap, 3) &&
    [place.margins, place.relations].every(
      (values) => Array.isArray(values) && values.length === 4,
    ) &&
    place.margins.every((value) => uint(value)) &&
    place.relations.every((value) => uint(value, 7))
  );
}
