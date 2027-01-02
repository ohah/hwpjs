import { createProjectionCanvasMetrics } from './projection-measure-memo.mjs';
import { equationPaintAt } from './equation-render-content.mjs';
import { floatingEquationFrame } from './floating-equation.mjs';
import { dutmalAt, dutmalPaintPlan } from './dutmal-paint.mjs';
import { picturePositionKey } from './picture-inline.mjs';
import { checkBoxPositionKey } from './checkbox-inline-layout.mjs';
import { canvasGlyphGeometry } from './canvas-glyph-geometry.mjs';
import { endMarkHeight } from './paragraph-end-mark.mjs';
import { controlHeight } from './control-line-height.mjs';

const raised = (size, height) => ({
  ...size,
  height: Math.max(size.height, height),
  ...(size.spacingBasisHeight === undefined
    ? {}
    : { spacingBasisHeight: Math.max(size.spacingBasisHeight, height) }),
});

// Canvas와 진단이 같은 원자/글꼴 측정을 사용합니다. 빈 문자열은 글꼴 기준 조회입니다.
export function createPreviewTextMeasure(
  ctx,
  fontAt,
  {
    pictures = new Map(),
    charts = new Map(),
    checkBoxes = new Map(),
    forms = new Map(),
    projectionMemo = false,
    stableContext = false,
    rawCanvasMetrics,
  } = {},
) {
  const projection = projectionMemo
    ? createProjectionCanvasMetrics(ctx, undefined, { stableContext, rawCanvasMetrics })
    : null;
  const measureText = projection ? (text) => projection.measureText(text) : undefined;
  // A line grows to its objects, but the space below it stays that of its text: so do over 2,000
  // lines with a table, a picture, an equation or a form control. Only an object that is said to
  // affect the line spacing widens that space too. An equation that is not seen leaves its line low.
  const objectSize = (item, width, height, paragraph, unit) => {
    const text = fontAt.fontHeight(paragraph, unit, 'text');
    const size = { width, height: item?.layout?.hidden ? height : Math.max(text, height) };
    return item?.affectLineSpacing === true ? size : { ...size, spacingBasisHeight: text };
  };
  // A letter is as wide and high wherever its shape and language are the same. A long document has a
  // few hundred of them and measures each hundreds of thousands of times.
  const letters = projection && fontAt.letterKey ? new Map() : null;
  const placed = [pictures, charts, checkBoxes, forms].some((items) => items.size);
  const letterStore = (text, paragraph, unit) => {
    if (text.length !== 1 || paragraph?.text?.[unit] !== text) return null;
    const code = text.charCodeAt(0);
    if (code < 0x20 || code === 0xfffc || (code >= 0xd800 && code <= 0xf8ff)) return null;
    // An object behind the letter or at its place changes the room it needs.
    if (paragraph.text[unit + 1] === '\ufffc' && paragraph.tableCell && pictures.size) return null;
    if (placed) {
      const { section, paragraph: number } = paragraph;
      const object = picturePositionKey(section, number, unit);
      const control = checkBoxPositionKey(section, number, unit);
      if (
        pictures.has(object) ||
        charts.has(object) ||
        checkBoxes.has(control) ||
        forms.has(control)
      )
        return null;
    }
    const key = fontAt.letterKey(paragraph, unit);
    if (key === null) return null;
    let store = letters.get(key);
    if (!store) letters.set(key, (store = new Map()));
    return store;
  };
  const measure = (text, paragraph, unit, kind) => {
    const font = fontAt(paragraph, unit, kind);
    if (projection) projection.setFont(font);
    else ctx.font = font;
    const atom = kind === 'text' && text !== '';
    const equation = atom ? equationPaintAt(paragraph, unit) : null;
    if (equation && floatingEquationFrame(paragraph, equation))
      return { width: 0, height: fontAt.fontHeight(paragraph, unit, kind) };
    if (equation) {
      const size = objectSize(
        equation,
        equation.layout.box.width,
        equation.layout.box.ascent + equation.layout.box.descent,
        paragraph,
        unit,
      );
      if (!equation.layout.hidden && size.width > 0) size.inlineEquationUnit = unit;
      return size;
    }
    const dutmal = atom ? dutmalAt(paragraph, unit) : null;
    if (dutmal) {
      const plan = dutmalPaintPlan(
        dutmal,
        ctx.font,
        fontAt.fontHeight(paragraph, unit, kind),
        (value, font) => {
          ctx.save();
          try {
            ctx.font = font;
            return ctx.measureText(value).width;
          } finally {
            ctx.restore();
            projection?.invalidateFont();
          }
        },
      );
      if (plan) return { width: plan.width, height: plan.height };
    }
    // Generated text (for example a footer) can share its paragraph and offsets
    // with body anchors. The displayed anchor may be a diamond, so check the source.
    if (atom && placed && paragraph?.text?.[unit - (paragraph.textStartUnit ?? 0)] === '\ufffc') {
      const key = picturePositionKey(paragraph.section, paragraph.paragraph, unit);
      const position = checkBoxPositionKey(paragraph.section, paragraph.paragraph, unit);
      const item =
        pictures.get(key) ?? charts.get(key) ?? checkBoxes.get(position) ?? forms.get(position);
      if (item) return objectSize(item, item.width, item.height, paragraph, unit);
    }
    const tiny = atom && fontAt.zeroHeightLetter?.(paragraph, unit, text);
    if (tiny) return { width: 0, height: tiny };
    const geometry = canvasGlyphGeometry(ctx, fontAt, paragraph, unit, kind, text, measureText);
    const { metrics } = geometry;
    const cell =
      atom && paragraph?.tableCell && geometry.measured
        ? fontAt.cellSpacing?.(paragraph, unit, text, geometry.width)
        : null;
    const width = cell?.width ?? geometry.width;
    const inkHeight = metrics.actualBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    let advance = cell
      ? cell.advance
      : atom && fontAt.characterAdvance
        ? fontAt.characterAdvance(paragraph, unit, kind, width)
        : width;
    // A glyph's ink can extend beyond its advance. Reserve that space before
    // an inline cell picture without stretching the glyph or changing its
    // terminal width if the picture wraps to the next line.
    if (
      atom &&
      paragraph?.tableCell &&
      pictures.size &&
      paragraph.text?.startsWith(text + '\ufffc', unit)
    ) {
      const next = picturePositionKey(paragraph.section, paragraph.paragraph, unit + text.length);
      if (pictures.get(next)) {
        const right =
          (metrics.actualBoundingBoxRight * geometry.calibration + (geometry.offset ?? 0)) *
          geometry.horizontalScale;
        if (Number.isFinite(right) && right > advance) advance = right;
      }
    }
    return {
      width,
      ...(cell?.preventWidening ? { preventWidening: true } : {}),
      ...(atom && text === ' ' && fontAt.wrapSpace?.(paragraph, unit) ? { wrapSpace: true } : {}),
      // A measured Latin glyph keeps its printed width even when a table
      // with zero character spacing is remeasured to match a saved height.
      ...(cell && (cell.fitGlyph || advance < width || /^[A-Za-z]$/.test(text))
        ? { fitGlyph: true }
        : {}),
      ...(advance !== width ? { advance } : {}),
      ...(kind === 'paragraph-marker' ? { em: fontAt.markerEm?.(paragraph, unit) } : {}),
      // A document sets its lines by the size of the letters, whatever the font draws.
      height: fontAt.documentMetrics
        ? fontAt.fontHeight(paragraph, unit, kind)
        : Math.max(
            fontAt.fontHeight(paragraph, unit, kind),
            Number.isFinite(inkHeight) ? inkHeight : 0,
          ),
    };
  };
  const letter = !letters
    ? measure
    : (text, paragraph, unit, kind) => {
        const store = kind === 'text' ? letterStore(text, paragraph, unit) : null;
        if (!store) return measure(text, paragraph, unit, kind);
        let measured = store.get(text);
        if (!measured)
          store.set(text, (measured = Object.freeze(measure(text, paragraph, unit, kind))));
        return measured;
      };
  if (!fontAt.documentMetrics) return letter;
  return (text, paragraph, unit, kind) => {
    const own = letter(text, paragraph, unit, kind);
    if (kind !== 'text') return own;
    const line = fontAt.fontLine?.(paragraph, unit);
    const size = line ? raised(own, line.height) : own;
    // Whoever measures an object itself asks for the text size at its place with an empty string.
    const source = paragraph?.text?.[unit - (paragraph.textStartUnit ?? 0)];
    if (!text && source !== '\ufffc') return size;
    // A displayed note number or expanded tab still occupies one source unit.
    // End marks and hidden controls use offsets in the original paragraph.
    const next = unit + (source === '\ufffc' || source === '\t' ? 1 : text.length);
    const end = Math.max(
      endMarkHeight(fontAt.fontHeight, paragraph, next),
      controlHeight(fontAt.fontHeight, paragraph, unit, next),
    );
    if (!end || (end <= size.height && !(end > size.spacingBasisHeight))) return size;
    return raised(size, end);
  };
}
