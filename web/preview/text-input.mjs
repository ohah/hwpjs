import { unmarkedText } from './field-marks.mjs';
import { hasPlainLetters } from './text-boundary-platform.mjs';

let segments, words;
function createSegmenter(granularity) {
  const Segmenter = globalThis.Intl?.Segmenter;
  if (typeof Segmenter !== 'function') throw Error('IntlSegmenterUnavailable');
  return new Segmenter('ko', { granularity });
}
const splitScalar = (text, unit) =>
  unit > 0 &&
  unit < text.length &&
  /[\uD800-\uDBFF]/u.test(text[unit - 1]) &&
  /[\uDC00-\uDFFF]/u.test(text[unit]);

/** Prefer a verified pre-input selection; otherwise use a minimal scalar-safe replacement. */
export function textChange(before, after, selection = null) {
  if (before === after) return null;
  let first = selection?.startUnit,
    last = selection?.endUnit;
  if (
    Number.isInteger(first) &&
    Number.isInteger(last) &&
    first >= 0 &&
    first <= last &&
    last <= before.length
  ) {
    if (first === last && after.length < before.length) {
      const removed = before.length - after.length;
      if (selection.inputType === 'deleteContentBackward') first -= removed;
      else if (selection.inputType === 'deleteContentForward') last += removed;
    }
    const inserted = after.length - (before.length - (last - first)),
      end = first + inserted;
    if (
      first >= 0 &&
      last <= before.length &&
      inserted >= 0 &&
      !splitScalar(before, first) &&
      !splitScalar(before, last) &&
      !splitScalar(after, first) &&
      !splitScalar(after, end) &&
      before.slice(0, first) === after.slice(0, first) &&
      before.slice(last) === after.slice(end)
    ) {
      return { startUnit: first, endUnit: last, text: after.slice(first, end) };
    }
  }
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  while (splitScalar(before, start) || splitScalar(after, start)) start--;
  let oldEnd = before.length,
    newEnd = after.length;
  while (oldEnd > start && newEnd > start && before[oldEnd - 1] === after[newEnd - 1]) {
    oldEnd--;
    newEnd--;
  }
  if (splitScalar(before, oldEnd) || splitScalar(after, newEnd)) {
    oldEnd++;
    newEnd++;
  }
  return { startUnit: start, endUnit: oldEnd, text: after.slice(start, newEnd) };
}
/** Where the caret may stand in a text. Asking for one place does not cut the whole text. */
export function graphemeBounds(text) {
  if (hasPlainLetters(text))
    return { has: (unit) => Number.isSafeInteger(unit) && unit >= 0 && unit <= text.length };
  return new Set(graphemeUnits(text));
}
export function graphemeUnits(text) {
  return [...(segments ??= createSegmenter('grapheme')).segment(text)]
    .map((s) => s.index)
    .concat(text.length);
}
/** 공백과 구두점을 건너뛴 단어 시작점으로 이동한다. toEnd면 앞으로 갈 때 단어 끝에서 멈춘다. */
export function wordBoundary(text, unit, forward, toEnd = false) {
  let previous = 0;
  for (const part of (words ??= createSegmenter('word')).segment(text)) {
    if (!part.isWordLike) continue;
    const stop = part.index + (toEnd ? part.segment.length : 0);
    if (forward && stop > unit) return stop;
    if (!forward && part.index >= unit) break;
    previous = part.index;
  }
  return forward ? text.length : previous;
}
/** The word at a UTF-16 caret, including its trailing boundary. */
export function wordSelectionRange(text, unit) {
  let trailing = null;
  for (const part of (words ??= createSegmenter('word')).segment(text)) {
    if (part.index > unit) break;
    if (!part.isWordLike) continue;
    const end = part.index + part.segment.length;
    if (unit < end) return [part.index, end];
    if (unit === end) trailing = [part.index, end];
  }
  return trailing;
}
/** The same word in a paragraph. The marks of a field have no width, so none of them ends a word. */
export function wordAround(paragraph, unit) {
  const plain = unmarkedText(paragraph);
  const word = wordSelectionRange(plain.text, plain.at(unit));
  return word && [plain.from(word[0]), plain.to(word[1])];
}
const LEAD = '\u1100-\u115f\ua960-\ua97c',
  VOWEL = '\u1160-\u11a7\ud7b0-\ud7c6',
  TAIL = '\u11a8-\u11ff\ud7cb-\ud7fb';
const JOINED = new RegExp(
  `(?:[${LEAD}]*(?:[가-힣]|[${VOWEL}]+)[${TAIL}]+|[${LEAD}]*[${VOWEL}]+|[${LEAD}]+)$`,
  'u',
);
/**
 * Where the syllable before the caret begins when it is written with letters that join. The browser
 * takes such letters away one by one, and a first letter that is left joins the syllable behind it.
 */
export function joinedSyllableStart(text, unit) {
  return JOINED.exec(text.slice(0, unit))?.index ?? unit;
}
export function snapUnit(text, unit, forward = false) {
  const bounds = graphemeUnits(text);
  return forward
    ? (bounds.find((b) => b >= unit) ?? text.length)
    : (bounds.filter((b) => b <= unit).at(-1) ?? 0);
}
