// What Hancom Office lets stand at the edges of a line, counted in the lines saved in documents: of
// 7,492 closing brackets none begins a line, of 26,226 full stops ten do, and no opening bracket ends
// one.
const NEVER_FIRST = new Set('.,)]}%?!;>_’”」』》〉】〕｝）］｣、。…‧․･°℃');
const NEVER_LAST = new Set('([{<‘“「『《〈【〔｛（［｢$#');
const isLatin = (character) => character > ' ' && character <= '~';
const isLetterOrDigit = (character) => /[A-Za-z0-9]/.test(character);
const NEW_PARAGRAPH = { latinWord: true, hangulWord: false, condense: 0 };

/** Whether a line may end between two characters that stand side by side in the text. */
export function mayBreakBetween(before, after, { latinWord, hangulWord }) {
  if (after === ' ') return false;
  if (/[ \t\u2007\ufffc]/.test(before) || /[\t\ufffc]/.test(after)) return true;
  if (hangulWord) return false;
  if (NEVER_FIRST.has(after) || NEVER_LAST.has(before)) return false;
  if (latinWord && isLatin(before) && isLatin(after))
    return before === '-' && isLetterOrDigit(after);
  return true;
}

/**
 * Decides for one line which character is the first that no longer fits, and where the line ends
 * then. `text` is the paragraph and `offset` the unit of its first character.
 */
export function createLineBreaker(paragraph, text, offset = 0) {
  const settings = paragraph?.paragraphShape?.lineBreak ?? NEW_PARAGRAPH;
  let spaces = 0;
  const overflows = (lineWidth, measured, width) =>
    lineWidth.probe(measured) - (spaces * settings.condense) / 100 > width + 1e-6;
  return {
    /** A space never begins a line. It stays at the end of the one before, outside its width. */
    hangs: (segment, lineWidth, measured, width) =>
      segment === ' ' && overflows(lineWidth, measured, width),
    overflows,
    add(segment, measured) {
      if (segment === ' ') spaces += typeof measured === 'number' ? measured : measured.width;
    },
    /**
     * Where the line ends when the character at `limit` no longer fits: the last place in it that
     * may end a line, or `limit` itself inside a word longer than the line.
     */
    end(boundaries, limit) {
      for (let index = boundaries.length - 1; index > 0; index--) {
        // Marks without width at the start of the line do not make one by themselves.
        if (boundaries[index].x <= boundaries[0].x) break;
        const unit = boundaries[index].unit;
        if (
          unit <= limit &&
          mayBreakBetween(text[unit - offset - 1], text[unit - offset] ?? '', settings)
        )
          return unit;
      }
      return limit;
    },
  };
}
