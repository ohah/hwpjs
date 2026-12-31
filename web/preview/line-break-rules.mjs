import { paragraphAlignmentKey } from './paragraph-alignments.mjs';

// What Hancom Office lets stand at the edges of a line, counted in the lines saved in documents: of
// 7,492 closing brackets none begins a line, of 26,226 full stops ten do, and no opening bracket ends
// one.
const NEVER_FIRST = new Set('.,)]}%?!;>_’”」』》〉】〕｝）］｣、。…‧․･°℃');
const NEVER_LAST = new Set('([{<‘“「『《〈【〔｛（［｢$#');
/** The space as wide as a letter hangs like the other: it ends 1,305 saved lines and begins none. */
const isSpace = (character) => character === ' ' || character === '\u3000';
const isLatin = (character) => character > ' ' && character <= '~';
const NEW_PARAGRAPH = { latinWord: true, hangulWord: false, condense: 0 };

/** What a space gives up at most, in whole steps of 4 units like the other lengths of a line. */
const spaceGives = (width, condense) => (Math.floor((width * 75 * condense) / 400 + 1e-6) * 4) / 75;
const remainder = (advance) => advance - (Math.floor((advance * 75) / 4 + 1e-6) * 4) / 75;

/** Whether a line may end between two characters that stand side by side in the text. */
export function mayBreakBetween(before, after, { latinWord, hangulWord }) {
  if (isSpace(after)) return false;
  if (/[ \u3000\t\u2007\ufffc]/.test(before) || /[\t\ufffc]/.test(after)) return true;
  if (hangulWord) return false;
  if (NEVER_FIRST.has(after) || NEVER_LAST.has(before)) return false;
  // Hyphenated words went to the next line whole in all 69 saved cases, numbers were cut in 14.
  if (latinWord && isLatin(before) && isLatin(after)) return before === '-' && /[0-9]/.test(after);
  return true;
}

// A retained automatic number starts the text just like its inline mark.
// A paragraph marker has its own indent and does not start a word.
export function retainedPrefixWidth(prefix) {
  return prefix?.width > 0 && prefix.kind !== 'paragraph-marker' && prefix.text ? prefix.width : 0;
}

/**
 * Decides for one line which character is the first that no longer fits, and where the line ends
 * then. `text` is the paragraph and `offset` the unit of its first character.
 */
export function createLineBreaker(paragraph, text, offset = 0, prefix = null) {
  const settings = paragraph?.paragraphShape?.lineBreak ?? NEW_PARAGRAPH;
  // The right edge of this text box aligns with the last inline object.
  // The following blanks keep their boundaries, just as at a soft wrap.
  const objectTail =
    paragraph?.drawingText &&
    paragraphAlignmentKey(paragraph.paragraphShape?.alignment) === 'RIGHT' &&
    /^\ufffc+ +$/.test(text);
  let given = 0,
    equationEnds,
    rounding = 0,
    tailStart,
    tailRounding = 0,
    spill = false,
    inWord = retainedPrefixWidth(prefix) > 0,
    started = inWord,
    full = false;
  // A paragraph set to one line ends it only where the text asks for a new one: 51 of 51 saved.
  const overflows = (lineWidth, measured, width) =>
    settings.singleLine !== true &&
    (full ||
      lineWidth.probe(measured) - given - (equationEnds && given > 0 ? rounding : 0) >
        width + 1e-6);
  return {
    /**
     * A space never begins a line. It stays at the end of the one before, outside its width. Where
     * spaces give way, they do so to finish a word: of 372 such lines that end inside a word, none
     * was already full at the word before.
     */
    hangs(segment, lineWidth, measured, width, unit) {
      if (
        segment === '»' &&
        measured?.closesObjectField === true &&
        measured.width === 0 &&
        measured.advance === 0
      )
        return true;
      if (!isSpace(segment)) return false;
      if (objectTail) return true;
      // In justified HFT text one excess space hangs at the end. Further
      // trailing spaces form a single blank line. Count whole four-unit
      // steps here, retaining the measured advances for caret placement.
      if (
        measured?.wrapSpace &&
        segment === ' ' &&
        started &&
        settings.condense === 0 &&
        settings.latinWord &&
        paragraphAlignmentKey(paragraph?.paragraphShape?.alignment) === 'JUSTIFY' &&
        text.endsWith('  ')
      ) {
        const advance = measured.advance ?? measured.width;
        if (
          lineWidth.nextX() - tailRounding > width + 1e-6 &&
          unit - offset > (tailStart ??= text.trimEnd().length)
        ) {
          spill = true;
          return false;
        }
        tailRounding += remainder(advance);
      }
      full ||= inWord && settings.condense > 0 && lineWidth.width() > width + 1e-6;
      return overflows(lineWidth, measured, width);
    },
    overflows,
    add(segment, measured) {
      // A visible equation can start a Korean word. A picture or an
      // automatic number has the same marker, but remains a break point.
      if (
        settings.hangulWord &&
        segment === '\ufffc' &&
        Number.isSafeInteger(measured?.inlineEquationUnit)
      )
        (equationEnds ??= new Set()).add(measured.inlineEquationUnit + 1);
      // For a condensed equation word, count completed advances in
      // four-unit steps. Keep full precision for the ink and the caret.
      if (settings.hangulWord && settings.condense > 0 && segment !== '\t')
        rounding += remainder(
          typeof measured === 'number' ? measured : (measured.advance ?? measured.width),
        );
      inWord = segment !== ' ';
      if (inWord || !measured?.wrapSpace) tailRounding = 0;
      started ||= inWord;
      // The spaces that begin a line keep their width.
      if (!inWord && started && settings.condense > 0)
        given += spaceGives(
          typeof measured === 'number' ? measured : measured.width,
          settings.condense,
        );
    },
    /**
     * Where the line ends when the character at `limit` no longer fits: the last place in it that
     * may end a line, or `limit` itself inside a word longer than the line.
     */
    end(boundaries, limit) {
      if (spill) return limit;
      for (let index = boundaries.length - 1; index > 0; index--) {
        // Marks without width at the start of the line do not make one by themselves.
        if (boundaries[index].x <= boundaries[0].x) break;
        const unit = boundaries[index].unit;
        if (equationEnds?.has(unit) && /[가-힣]/.test(text[unit - offset])) continue;
        // A leading minus is part of the number. A hyphen between two
        // ranges of digits still provides a break opportunity.
        if (unit === 1 && offset === 0 && text[0] === '-' && /[0-9]/.test(text[1])) continue;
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
