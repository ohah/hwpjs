/**
 * The letters of the pages as text that no reader draws, over the picture of each page. The font has
 * no shapes: a letter is a number, and a table says which characters it stands for.
 */
const MAX_CODES = 65000;
/**
 * Readers judge which letters lie on each other by the widest of the font, so that one wide tab
 * would cost them the letters after each narrow one. The rest of a wide letter is a step.
 */
const widest = (text) => (text.trim() ? 2 : 1);
/** The share of a letter that stands above its base line. */
const ASCENT = 0.85;

const number = (value, precision = 1000) => {
  const text = (Math.round(value * precision) / precision).toString();
  if (!Number.isFinite(value) || text.includes('e')) throw Error('InvalidPrintPdfText');
  return text;
};
const hex = (value) => value.toString(16).padStart(4, '0').toUpperCase();
const utf16 = (text) => Array.from(text.split(''), (unit) => hex(unit.charCodeAt(0))).join('');

export function createPdfText() {
  // One code for each text in each width, as widths differ from font to font.
  const codes = new Map(),
    widths = [],
    texts = [];
  const codeOf = (text, em) => {
    const key = `${Math.round(em * 20)} ${text}`;
    let code = codes.get(key);
    if (code === undefined) {
      if (texts.length >= MAX_CODES) return null;
      code = texts.push(text);
      widths.push(Math.round(em * 1000));
      codes.set(key, code);
    }
    return code;
  };
  return {
    used: () => texts.length > 0,
    /** The operators for one page. `runs` are those of `recordPageText`. */
    page(runs, { width, height, pixelWidth, pixelHeight }) {
      const across = width / pixelWidth,
        down = height / pixelHeight,
        parts = [];
      for (const { matrix, height: size, width: long, letters } of runs) {
        if (!letters.length || !(size > 0)) continue;
        const [a, b, c, d, e, f] = matrix;
        // Numbers of other pages are painted too, out of sight.
        const ends = [0, long].flatMap((far) =>
          [0, size].map((low) => [a * far + c * low + e, b * far + d * low + f]),
        );
        const beyond = (axis, most) =>
          ends.every((end) => end[axis] <= 0) || ends.every((end) => end[axis] >= most);
        if (beyond(0, pixelWidth) || beyond(1, pixelHeight)) continue;
        const x = c * size * ASCENT + e,
          y = d * size * ASCENT + f;
        const shown = [];
        let complete = true;
        let pen = 0;
        for (const letter of letters) {
          const em = Math.min(widest(letter.text), Math.max(0, letter.width / size)),
            code = codeOf(letter.text, em);
          if (code === null) {
            complete = false;
            continue;
          }
          // TJ subtracts a displacement in thousandths of an em. Target
          // each painted origin so rounding cannot accumulate across a line.
          const target = Math.round((letter.x / size) * 1000);
          if (!Number.isSafeInteger(target)) throw Error('InvalidPrintPdfText');
          if (pen !== target) shown.push(pen - target);
          shown.push(`<${hex(code)}>`);
          pen = target + widths[code - 1];
        }
        if (!shown.length) continue;
        // A reader can otherwise split a diagonal label into one line per
        // glyph. Keep the individual positions and identify the whole run.
        const diagonal = Math.abs(a) > 1e-6 && Math.abs(b) > 1e-6;
        const word =
          diagonal && complete && letters.length > 1 && letters.length <= 256
            ? letters.map((letter) => letter.text).join('')
            : '';
        const grouped = word.length > 0 && word.length <= 1024;
        if (grouped) parts.push(`/Span << /ActualText <FEFF${utf16(word)}> >> BDC\n`);
        // Only factors multiply the error along the line. Keep origins on
        // the same 0.001 pt grid so aligned table cells retain their order.
        const factors = [a * across, -b * down, -c * across, d * down]
          .map((factor) => number(factor, 1e6))
          .join(' ');
        parts.push(
          `/T ${number(size, 1e6)} Tf\n` +
            `${factors} ${number(x * across)} ${number(height - y * down)} Tm\n` +
            `[${shown.join('')}] TJ\n`,
        );
        if (grouped) parts.push('EMC\n');
      }
      return parts.length ? `BT\n3 Tr\n${parts.join('')}ET\n` : '';
    },
    /** `/W` of the font: codes begin at 1 and have no gap. */
    widths: () => `[1 [${widths.join(' ')}]]`,
    /** Every code shows the one empty glyph. Two bytes for each code from 0. */
    glyphs: () =>
      Uint8Array.from({ length: (texts.length + 1) * 2 }, (_, index) =>
        Number(index > 1 && index % 2),
      ),
    /** What each code stands for. */
    unicode() {
      const blocks = [];
      for (let from = 0; from < texts.length; from += 100) {
        const rows = texts.slice(from, from + 100);
        blocks.push(
          `${rows.length} beginbfchar\n` +
            rows.map((text, index) => `<${hex(from + index + 1)}> <${utf16(text)}>\n`).join('') +
            'endbfchar\n',
        );
      }
      return (
        '/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n' +
        '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def\n' +
        '/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n' +
        `1 begincodespacerange\n<0000> <FFFF>\nendcodespacerange\n${blocks.join('')}` +
        'endcmap\nCMapName currentdict /CMap defineresource pop\nend\nend\n'
      );
    },
  };
}
