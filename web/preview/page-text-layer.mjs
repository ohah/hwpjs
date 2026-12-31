/**
 * What a page says in letters. The painters tell it here while they draw, so that a PDF whose pages
 * are pictures can still be searched, selected and copied.
 */
import { canvasFontSize } from './canvas-font-size.mjs';
import { oldHangulSyllable } from './old-hangul-glyph.mjs';

const layers = new WeakMap();
const MAX_LETTERS = 200000;

/** The layer of a canvas whose letters somebody wants, or undefined. */
export const pageTextLayer = (ctx) => layers.get(ctx);

/** Draws text and tells the layer of the canvas about it. */
export function fillPageText(ctx, text, x, y, most, copy = text) {
  if (most === undefined) ctx.fillText(text, x, y);
  else ctx.fillText(text, x, y, most);
  layers.get(ctx)?.drawn(text, x, y, most, copy);
}

// What stands for an object and what no reader can show is not text.
// oxlint-disable-next-line no-control-regex
const HIDDEN = /[\u0000-\u001f\u007f\ufffc\ufffb\ufeff]/g;

/**
 * Letters are kept in runs along one line. `matrix` takes a run from its own pixels, with the
 * upper left corner of its first letter at 0, 0, to those of the canvas.
 */
export function recordPageText(ctx) {
  let runs = [],
    run = null,
    letters = 0;
  const layer = {
    /** A canvas is painted anew. */
    begin() {
      runs = [];
      run = null;
      letters = 0;
    },
    /** The letters after this belong to another line. */
    line() {
      run = null;
    },
    // The printed dots all belong to one source tab. Do not let an oversized
    // tab consume the page's letter budget before the following text.
    tab(dots, x, y, width, height, place) {
      if (!dots || dots.count > MAX_LETTERS - letters) {
        layer.letter('\t', x, y, width, height, place);
        return;
      }
      for (let i = 0; i < dots.count; i++)
        layer.letter('·', dots.left + i * dots.step, y, dots.step, height, place);
    },
    // One source marker can draw several letters. Give each a share of
    // the painted width, as for the separate prefix of an HWPX note.
    inline(text, x, y, width, height, place, numberSource) {
      if (text.length > 1 && numberSource) layer.word(text, x, y, width, height, place);
      else layer.letter(text, x, y, width, height, place);
    },
    letter(text, x, y, width, height, place = null) {
      const shown =
        text === '\t'
          ? ' '
          : (oldHangulSyllable(text)?.joined ?? text.replace(HIDDEN, '').replace('\u00ad', '-'));
      const matrix = ctx.getTransform?.();
      if (!matrix || !shown || !(height > 0) || !(width >= 0) || ++letters > MAX_LETTERS) return;
      const { a, b, c, d, e, f } = matrix;
      const end = run && run.x + run.width;
      if (
        !run ||
        run.y !== y ||
        run.height !== height ||
        run.matrix[0] !== a ||
        run.matrix[1] !== b ||
        run.matrix[2] !== c ||
        run.matrix[3] !== d ||
        run.origin[0] !== e ||
        run.origin[1] !== f ||
        x < end - height / 2 ||
        x > end + height * 4
      ) {
        run = {
          matrix: [a, b, c, d, a * x + c * y + e, b * x + d * y + f],
          origin: [e, f],
          x,
          y,
          width: 0,
          height,
          section: place?.section,
          paragraph: place?.paragraph,
          letters: [],
        };
        runs.push(run);
      }
      run.letters.push({ text: shown, x: x - run.x, width, unit: place?.unit });
      run.width = Math.max(run.width, x + width - run.x);
    },
    /** A few letters that are drawn at once share the width by what each takes alone. */
    word(text, x, y, width, height, place) {
      const parts = [...text],
        wide = parts.map((part) => ctx.measureText(part).width),
        whole = wide.reduce((sum, one) => sum + one, 0);
      let at = x;
      for (const [index, part] of parts.entries()) {
        const share = whole > 0 ? (wide[index] / whole) * width : width / parts.length;
        layer.letter(part, at, y, share, height, place);
        at += share;
      }
    },
    /** Text as `fillText` puts it with the font and the alignment of the canvas. */
    drawn(text, x, y, most = Infinity, copy = text) {
      const size = canvasFontSize(ctx.font)?.pixels;
      if (!size) return;
      const width = Math.min(ctx.measureText(text).width, most),
        { textAlign, textBaseline } = ctx;
      layer.line();
      layer.word(
        copy,
        x - (textAlign === 'center' ? width / 2 : /right|end/.test(textAlign) ? width : 0),
        y - (textBaseline === 'middle' ? size / 2 : textBaseline === 'top' ? 0 : size * 0.85),
        width,
        size,
      );
      layer.line();
    },
    /** The letters of a picture that was painted elsewhere, now drawn at x, y in this size. */
    place(others, x, y, scaleX, scaleY) {
      const own = ctx.getTransform?.();
      if (!own) return;
      const put = (px, py) => [own.a * px + own.c * py, own.b * px + own.d * py];
      for (const one of others) {
        if (letters + one.letters.length > MAX_LETTERS) break;
        letters += one.letters.length;
        const [a, b, c, d, e, f] = one.matrix;
        const right = put(a * scaleX, b * scaleY),
          down = put(c * scaleX, d * scaleY),
          corner = put(x + e * scaleX, y + f * scaleY);
        runs.push({
          ...one,
          matrix: [...right, ...down, corner[0] + own.e, corner[1] + own.f],
          section: undefined,
          paragraph: undefined,
        });
      }
      run = null;
    },
    /** What was painted since the canvas was begun. */
    runs: () =>
      runs.map(({ matrix, height, width, section, paragraph, letters: own }) => ({
        matrix,
        height,
        width,
        section,
        paragraph,
        letters: own,
      })),
  };
  layers.set(ctx, layer);
  return layer;
}
