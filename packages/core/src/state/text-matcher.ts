import { createLiteralMatcher, validateLiteralQuery } from './literal-matches.ts';

export interface TextMatchOptions {
  /** Letters match in their own case only. This is the default. */
  readonly matchCase?: boolean;
  /** No letter or digit goes on before or behind the match. */
  readonly wholeWord?: boolean;
  /** Spaces count neither in the query nor inside a match. */
  readonly ignoreSpace?: boolean;
}
export interface TextRange {
  readonly startUnit: number;
  readonly endUnit: number;
}

const isSpace = (code: number) =>
  code === 0x20 || code === 0xa0 || code === 0x2007 || code === 0x3000;

/** `src/text/literal_matcher.zig` holds the same tables for replacing in the whole document. */
const cases = [
  [0x41, 0x5a, 0x20],
  [0xc0, 0xd6, 0x20],
  [0xd8, 0xde, 0x20],
  [0x391, 0x3a1, 0x20],
  [0x3a3, 0x3ab, 0x20],
  [0x410, 0x42f, 0x20],
  [0xff21, 0xff3a, 0x20],
  [0x400, 0x40f, 0x50],
  [0x2160, 0x216f, 0x10],
  [0x24b6, 0x24cf, 0x1a],
];
const words = [
  [0x30, 0x39],
  [0x41, 0x5a],
  [0x61, 0x7a],
  [0x5f, 0x5f],
  [0xaa, 0xaa],
  [0xb5, 0xb5],
  [0xba, 0xba],
  [0xc0, 0xd6],
  [0xd8, 0xf6],
  [0xf8, 0x1fff],
  [0x2150, 0x218f],
  [0x3005, 0x3007],
  [0x3021, 0x3029],
  [0x3031, 0x3035],
  [0x3040, 0xdfff],
  [0xf900, 0xfeff],
  [0xff10, 0xff19],
  [0xff21, 0xff3a],
  [0xff41, 0xff5a],
  [0xff66, 0xffdc],
  [0x20000, 0x3ffff],
];
const fold = (code: number) => {
  for (const [first, last, step] of cases) if (code >= first && code <= last) return code + step;
  return code;
};
const isWord = (code: number) => words.some(([first, last]) => code >= first && code <= last);

/** A new object with the options that differ from a literal search, or undefined. */
export function textMatchOptions(input: unknown): TextMatchOptions | undefined {
  if (input === undefined) return undefined;
  if (
    !input ||
    typeof input !== 'object' ||
    ![Object.prototype, null].includes(Object.getPrototypeOf(input)) ||
    Object.entries(input).some(
      ([key, value]) =>
        !['matchCase', 'wholeWord', 'ignoreSpace'].includes(key) ||
        (value !== undefined && typeof value !== 'boolean'),
    )
  )
    throw Error('InvalidTextMatchOptions');
  const { matchCase, wholeWord, ignoreSpace } = input as TextMatchOptions;
  const options = {
    ...(matchCase === false && { matchCase }),
    ...(wholeWord && { wholeWord }),
    ...(ignoreSpace && { ignoreSpace }),
  };
  return Object.keys(options).length ? Object.freeze(options) : undefined;
}

/** Finds a query in one paragraph after another. */
export function createTextMatcher(query: string, input?: TextMatchOptions, overlapping = false) {
  const options = textMatchOptions(input);
  if (!options) {
    const starts = createLiteralMatcher(query, undefined, overlapping);
    return function* literal(text: string): Generator<TextRange> {
      for (const at of starts(text)) yield { startUnit: at, endUnit: at + query.length };
    };
  }
  validateLiteralQuery(query);
  const matchCase = options.matchCase !== false;
  const read = (text: string, skipSpaces: boolean) => {
    const codes: number[] = [],
      starts: number[] = [],
      ends: number[] = [];
    for (let at = 0; at < text.length;) {
      const code = text.codePointAt(at)!,
        end = at + (code > 0xffff ? 2 : 1);
      if (!skipSpaces || !isSpace(code)) {
        codes.push(matchCase ? code : fold(code));
        starts.push(at);
        ends.push(end);
      }
      at = end;
    }
    return { codes, starts, ends };
  };
  // Nothing but spaces can only be looked for as it is.
  const skipSpaces =
    options.ignoreSpace === true && [...query].some((letter) => !isSpace(letter.codePointAt(0)!));
  const wanted = read(query, skipSpaces).codes,
    prefix = new Uint32Array(wanted.length);
  for (let at = 1, matched = 0; at < wanted.length; at++) {
    while (matched && wanted[at] !== wanted[matched]) matched = prefix[matched - 1];
    if (wanted[at] === wanted[matched]) matched++;
    prefix[at] = matched;
  }
  const before = (text: string, at: number) => {
    const low = text.charCodeAt(at - 1);
    return low >= 0xdc00 && low <= 0xdfff ? text.codePointAt(at - 2)! : low;
  };
  const whole = (text: string, { startUnit, endUnit }: TextRange) =>
    !(startUnit > 0 && isWord(before(text, startUnit)) && isWord(text.codePointAt(startUnit)!)) &&
    !(endUnit < text.length && isWord(text.codePointAt(endUnit)!) && isWord(before(text, endUnit)));
  return function* matches(text: string): Generator<TextRange> {
    const { codes, starts, ends } = read(text, skipSpaces);
    for (let at = 0, matched = 0; at < codes.length; at++) {
      while (matched && codes[at] !== wanted[matched]) matched = prefix[matched - 1];
      if (codes[at] === wanted[matched]) matched++;
      if (matched < wanted.length) continue;
      const range = { startUnit: starts[at + 1 - matched], endUnit: ends[at] };
      if (options.wholeWord && !whole(text, range)) matched = prefix[matched - 1];
      else {
        yield range;
        matched = overlapping ? prefix[matched - 1] : 0;
      }
    }
  };
}

export function textHasMatch(text: string, query: string, match?: TextMatchOptions): boolean {
  return !createTextMatcher(query, match)(text).next().done;
}

/** A part of the whole text. Rows count as in `DocumentTextSnapshot.rows`. */
export interface DocumentTextRange {
  readonly from: Readonly<{ row: number; unit: number }>;
  readonly to: Readonly<{ row: number; unit: number }>;
}
export function checkedTextRange(
  input: unknown,
  rows: readonly Readonly<{ text: string }>[],
): DocumentTextRange | undefined {
  if (input === undefined) return undefined;
  const { from, to } = (input ?? {}) as DocumentTextRange;
  for (const point of [from, to])
    if (
      !point ||
      !rows[point.row] ||
      !Number.isSafeInteger(point.unit) ||
      point.unit < 0 ||
      point.unit > rows[point.row].text.length
    )
      throw Error('InvalidDocumentTextRange');
  if (from.row > to.row || (from.row === to.row && from.unit > to.unit))
    throw Error('InvalidDocumentTextRange');
  return {
    from: { row: from.row, unit: from.unit },
    to: { row: to.row, unit: to.unit },
  };
}
export const rangeHolds = (range: DocumentTextRange, row: number, at: TextRange) =>
  (row > range.from.row || (row === range.from.row && at.startUnit >= range.from.unit)) &&
  (row < range.to.row || (row === range.to.row && at.endUnit <= range.to.unit));
