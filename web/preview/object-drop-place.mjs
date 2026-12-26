/** Whether dropping an object that stands in the text at `from` would leave it where it is. */
export const staysInPlace = (from, to) =>
  from.section === to.section &&
  from.paragraph === to.paragraph &&
  (to.unit === from.unit || to.unit === from.unit + 1);

/**
 * Where a place in the text is after the object at `from` has gone. `before` and `after` are the
 * paragraphs of the document, and `inner` tells the paragraphs that went with the object.
 * Null when the document did not lose exactly that object.
 */
export function placeAfterRemoval({ before, after, from, to, inner = () => false }) {
  const of = (rows, section) => rows.filter((row) => row.section === section);
  const old = of(before, from.section);
  const removed = old.length - of(after, from.section).length;
  const first = old.find(inner)?.paragraph;
  if (removed < 0 || (removed > 0 && first === undefined)) return null;
  const moved = (at) => {
    if (at.section !== from.section || !removed || at.paragraph < first) return at.paragraph;
    return at.paragraph < first + removed ? null : at.paragraph - removed;
  };
  const text = (rows, section, paragraph) =>
    rows.find((row) => row.section === section && row.paragraph === paragraph)?.text;
  const host = text(before, from.section, from.paragraph);
  const left = host?.slice(0, from.unit) + host?.slice(from.unit + 1);
  const together = from.section === to.section && from.paragraph === to.paragraph;
  const paragraph = moved(to);
  if (
    host?.[from.unit] !== '\ufffc' ||
    text(after, from.section, moved(from)) !== left ||
    paragraph === null ||
    text(after, to.section, paragraph) !==
      (together ? left : text(before, to.section, to.paragraph))
  )
    return null;
  return {
    section: to.section,
    paragraph,
    unit: together && to.unit > from.unit ? to.unit - 1 : to.unit,
  };
}
