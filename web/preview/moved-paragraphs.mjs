/** The names under which a display keeps the number of a paragraph. */
const PARAGRAPH = new Set([
  'paragraph',
  'hostParagraph',
  'nextMergeParagraph',
  'previousMergeParagraph',
  'captionParagraphs',
  'paragraphs',
]);
const ORDINAL = /문단 (\d+)/;

/** A cell or a caption lists the paragraphs in it, so also the one that came or went. */
function movedList(list, { last, shift }) {
  const numbers = list
    .filter((number) => shift > 0 || number !== last)
    .map((number) => (number > last ? number + shift : number));
  if (shift > 0) numbers.splice(numbers.indexOf(last) + 1, 0, last + 1);
  return numbers;
}

/**
 * A value of the display after the paragraphs behind `last` count `shift` more. What names none of
 * them stays the very same object. The sections of a document count their paragraphs together.
 */
export function movedParagraphs(value, key, move) {
  if (typeof value === 'number')
    return value > move.last && PARAGRAPH.has(key) ? value + move.shift : value;
  if (typeof value === 'string') {
    if (key !== 'label') return value;
    const ordinal = Number(ORDINAL.exec(value)?.[1]);
    return ordinal - 1 > move.last
      ? value.replace(ORDINAL, () => `문단 ${ordinal + move.shift}`)
      : value;
  }
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
  let result = value;
  if (Array.isArray(value)) {
    if (PARAGRAPH.has(key) && value.includes(move.last)) return movedList(value, move);
    for (let index = 0; index < value.length; index++) {
      const item = value[index],
        next = movedParagraphs(item, key, move);
      if (next === item) continue;
      if (result === value) result = value.slice();
      result[index] = next;
    }
    return result;
  }
  for (const name of Object.keys(value)) {
    const item = value[name],
      next = movedParagraphs(item, name, move);
    if (next === item) continue;
    if (result === value) result = { ...value };
    result[name] = next;
  }
  return result;
}

/** What takes such a move back. */
export const movedBack = (move) => ({ ...move, last: move.last + move.shift, shift: -move.shift });
