import {
  createProjectionFontCache,
  createProjectionRangeIndex,
  paragraphCharacterRange,
} from './projection-measure-memo.mjs';
/** Native size/emphasis with system fonts; not original font or page shaping. */
import { underlineStyle } from './underline-style.mjs';
import { strikeStyle } from './strike-style.mjs';
import {
  createCharacterFontDisplay,
  createCharacterFontSource,
} from './character-font-display.mjs';
import { characterSpacingDelta } from './character-spacing-arithmetic.mjs';
import {
  bodyMyeongjo,
  bodyHumanDotumEm,
  bodySinmyeongjo,
  dotListSpacing,
  hftCellSpacing,
} from './hft-cell-spacing.mjs';
import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { createCharacterFontMetricDisplay } from './character-font-metric-display.mjs';
import { characterScriptStyle } from './character-script-style.mjs';
import { characterReliefStyle } from './character-relief-style.mjs';
import { characterShadowStyle } from './character-shadow-style.mjs';
import {
  isNoteReference,
  automaticNumberSource,
  storedAutomaticNumberText,
} from './automatic-number-text.mjs';
import { createFontLanguageResolver } from './font-language-context.mjs';
import { characterOutlineStyle } from './character-outline-style.mjs';
import { createHancomLineSymbol } from './hancom-line-symbol.mjs';
import {
  compressedMalgunCell,
  createMeasuredFontWidth,
  createTriangleAmountLookup,
  externalGothicTtf,
  gulimCellLabel,
  malgunCellStar,
  malgunListGlyph,
  mediumBatangEm,
  printedBatangCell,
  usesGulimCheFallback,
  usesKoPubDotum,
} from './measured-font-width.mjs';
import { createFontLineHeight } from './font-line-height.mjs';
import { hasFixedDotSlot, paragraphMarkerStyle } from './paragraph-marker.mjs';
import { characterBorderPlans } from './character-borders.mjs';
/** 본문 글자처럼 상대 크기와 장평을 적용하는 것. */
const bodyKinds = new Set(['text', 'paragraph-marker']);

// Mac Viewer uses integer four-unit steps for the gap as well as the
// measured glyph. The advance changes the next origin, not the ink width.
function printedAdvance(width, percent) {
  const units = (width * 75) / 4;
  const steps = Math.round(units + units * Number.EPSILON * 2);
  const delta = characterSpacingDelta(steps, percent);
  return delta !== null && percent >= -50 && percent <= 50 ? ((steps + delta) * 4) / 75 : null;
}

/** 언어별 글꼴·크기·장평을 고를 때 볼 글자. 머리표는 본문이 아니라 머리표 자신의 글자다. */
// In HWP the retained note mark precedes the first space. Mirror that
// font context alone in HWPX, without adding an editable unit.
const noteContexts = new WeakMap();
function glyphSource(paragraph, unit, kind) {
  if (kind === 'paragraph-marker') return { text: paragraphMarkerStyle(paragraph)?.text, unit: 0 };
  const text = paragraph?.text;
  if (
    paragraph?.automaticNumberPrefixes?.length === 1 &&
    typeof text === 'string' &&
    (kind === 'text' || kind === 'number-prefix') &&
    automaticNumberSource(paragraph, 0, 'number-prefix')
  ) {
    let context = noteContexts.get(paragraph);
    if (context?.original !== text) {
      context = { original: text, display: '\ufffc' + text };
      noteContexts.set(paragraph, context);
    }
    return { text: context.display, unit: kind === 'number-prefix' ? 0 : unit + 1 };
  }
  return { text, unit };
}

export function createTextStyle(content, baseFont, { projectionMemo = false } = {}) {
  const fontCache = projectionMemo ? createProjectionFontCache() : null;
  const rangeAt = projectionMemo ? createProjectionRangeIndex() : paragraphCharacterRange;
  const documentFont = createCharacterFontDisplay(content);
  const metrics = createCharacterFontMetricDisplay(content);
  const triangleAmount = createTriangleAmountLookup();
  const measuredWidth = createMeasuredFontWidth(content, metrics, triangleAmount);
  const sourceAt = createCharacterFontSource(content);
  const fontLine = createFontLineHeight(content, sourceAt);
  const hancomLineSymbol = createHancomLineSymbol(content);
  const shapes = new Map((content.characterShapes ?? []).map((shape) => [shape.id, shape]));
  const colors = new Map((content.characterTextColors ?? []).map((row) => [row.id, row.color]));
  const shades = new Map((content.characterShades ?? []).map((row) => [row.id, row]));
  const borders = characterBorderPlans(content);
  const effects = new Map((content.characterEffects ?? []).map((row) => [row.id, row]));
  const emphasisMarks = new Map(
    (content.characterEmphasisMarks ?? []).map((row) => [row.id, row.mark]),
  );
  const outlines = new Map((content.characterOutlines ?? []).map((row) => [row.id, row]));
  const shadows = new Map((content.characterShadows ?? []).map((row) => [row.id, row]));
  const underlines = new Map((content.characterUnderlines ?? []).map((row) => [row.id, row.kind]));
  const underlineStyles = new Map(
    (content.characterUnderlineStyles ?? []).map((row) => [row.id, row]),
  );
  const strikes = new Map((content.characterStrikes ?? []).map((row) => [row.id, row.enabled]));
  const strikeStyles = new Map((content.characterStrikeStyles ?? []).map((row) => [row.id, row]));
  const shapeAt = (paragraph, unit, kind) => {
    if (!['text', 'number-prefix', 'paragraph-marker'].includes(kind)) return null;
    const own = kind === 'paragraph-marker' ? paragraphMarkerStyle(paragraph)?.charShapeId : null;
    if (Number.isInteger(own)) return shapes.get(own);
    const range = rangeAt(paragraph, unit);
    return range?.charShapeId === null ? null : shapes.get(range?.charShapeId);
  };
  const languageAt = createFontLanguageResolver();
  const points = (shape) =>
    Number.isInteger(shape?.height) && shape.height > 0 ? shape.height / 100 : null;
  const baseResolve = (paragraph, unit, kind = 'text') => {
    const shape = shapeAt(paragraph, unit, kind),
      glyph = glyphSource(paragraph, unit, kind),
      nominal = points(shape);
    const size =
      nominal === null || !bodyKinds.has(kind)
        ? nominal
        : metrics.relativeHeight(shape?.id, glyph.text, glyph.unit, shape.height) / 100;
    const family =
      kind === 'text' || kind === 'number-prefix' || kind === 'paragraph-marker'
        ? documentFont(shape?.id, glyph.text, glyph.unit)
        : null;
    const build = () => {
      let font = size === null ? baseFont : baseFont.replace(/\d+(?:\.\d+)?px/, `${size}pt`);
      if (family)
        font = font.replace(/(\d+(?:\.\d+)?(?:px|pt)\s+)/, (_, prefix) => `${prefix}${family}, `);
      return `${shape?.italic ? 'italic ' : ''}${shape?.bold ? 'bold ' : ''}${font}`;
    };
    return fontCache
      ? fontCache.get(size, family, Boolean(shape?.bold), Boolean(shape?.italic), build)
      : build();
  };
  const script = (paragraph, unit, kind = 'text') => {
    const source = automaticNumberSource(paragraph, unit, kind);
    if (source && storedAutomaticNumberText(source) !== null)
      return characterScriptStyle(
        {
          superscript: source.format.supscript || isNoteReference(paragraph, unit, kind),
          subscript: false,
        },
        baseResolve(paragraph, unit, kind),
      );
    return kind !== 'text' || paragraph?.text?.[unit] === '\ufffc'
      ? null
      : characterScriptStyle(
          effects.get(shapeAt(paragraph, unit, kind)?.id),
          baseResolve(paragraph, unit, kind),
        );
  };
  const resolve = (paragraph, unit, kind = 'text') =>
    script(paragraph, unit, kind)?.font ?? baseResolve(paragraph, unit, kind);
  // The Mac viewer places zero-height body letters on top of one another.
  // Keep their original units and a 0.12 pt text layer even though they have no advance.
  if (
    usesDocumentFontMetrics(content.format) &&
    [...shapes.values()].some((shape) => shape.height === 0)
  )
    resolve.zeroHeightLetter = (paragraph, unit, text) => {
      if (!text || paragraph?.tableCell || paragraph?.drawingText || /[\t\r\n\ufffc]/u.test(text))
        return null;
      const at = unit - (paragraph?.textStartUnit ?? 0);
      if (at < 0 || !paragraph?.text?.startsWith(text, at)) return null;
      return shapeAt(paragraph, unit, 'text')?.height === 0 ? 0.16 : null;
    };
  /** What the size and the font of a letter depend on besides the letter itself. */
  resolve.letterKey = (paragraph, unit) => {
    const shape = shapeAt(paragraph, unit, 'text');
    if (!Number.isSafeInteger(shape?.id) || !Number.isSafeInteger(shape.height)) return null;
    const glyph = glyphSource(paragraph, unit, 'text');
    const language = languageAt(glyph.text, glyph.unit);
    if (language === null) return null;
    // A leading dot can change both its own metrics and those of the
    // following syllables. Later dots still use the ordinary cell width.
    const list =
      paragraph.tableCell &&
      paragraph.text?.[0] === '∙' &&
      (unit === 0 || paragraph.text[unit] !== '∙');
    const amount = paragraph.tableCell && triangleAmount(paragraph);
    const place = amount ? 4 : list ? 3 : paragraph.tableCell ? 2 : paragraph.drawingText ? 1 : 0;
    return ((shape.id * 8 + language) * 5 + place) * 1e6 + shape.height;
  };
  resolve.displayGlyph = (paragraph, unit, kind, text) =>
    hancomLineSymbol(shapeAt, resolve, paragraph, unit, kind, text);
  if (content.fontFaces?.some((face) => face.name === '명조'))
    resolve.wrapSpace = (paragraph, unit) => {
      if (paragraph?.tableCell || paragraph?.drawingText) return false;
      const shape = shapeAt(paragraph, unit, 'text');
      if (!shape) return false;
      const glyph = glyphSource(paragraph, unit, 'text');
      const source = sourceAt(shape.id, glyph.text, glyph.unit);
      return bodyMyeongjo(content.format, source, shape);
    };
  resolve.measuredWidth = (paragraph, unit, kind, text) =>
    measuredWidth(
      shapeAt(paragraph, unit, kind),
      paragraph,
      unit,
      kind,
      text,
      () => resolve(paragraph, unit, kind),
      paragraph?.automaticNumberPrefixes?.length ? glyphSource(paragraph, unit, kind) : undefined,
    );
  resolve.horizontalScale = (paragraph, unit, kind = 'text') => {
    if (!bodyKinds.has(kind)) return 1;
    const glyph = glyphSource(paragraph, unit, kind);
    return metrics.horizontalScale(shapeAt(paragraph, unit, kind)?.id, glyph.text, glyph.unit);
  };
  // 상대 크기와 장평을 적용한 전각 글자 하나의 폭.
  const letterSize = (paragraph, unit, kind = 'text') => {
    const shape = shapeAt(paragraph, unit, kind);
    if (points(shape) === null) return null;
    const glyph = glyphSource(paragraph, unit, kind);
    return (
      (metrics.relativeHeight(shape.id, glyph.text, glyph.unit, shape.height) / 100) *
      (96 / 72) *
      metrics.horizontalScale(shape.id, glyph.text, glyph.unit)
    );
  };
  resolve.cellSpacing = (paragraph, unit, text, width) => {
    const shape = shapeAt(paragraph, unit, 'text');
    if (!shape || text !== paragraph.text?.[unit]) return null;
    const glyph = glyphSource(paragraph, unit, 'text');
    if (hasFixedDotSlot(paragraph)) {
      const spacing = dotListSpacing(content.format, sourceAt, metrics, shape, glyph);
      if (spacing) return spacing;
    }
    if (
      !paragraph.drawingText &&
      ((shape.height === 1200 &&
        /^[가-힣]$/.test(text) &&
        printedBatangCell(content.format, sourceAt, shape)) ||
        (shape.height === 900 &&
          gulimCellLabel(content.format, sourceAt(shape.id, glyph.text, glyph.unit), shape, text)))
    )
      return {
        width,
        advance: metrics.characterAdvance(shape.id, glyph.text, glyph.unit, width),
        preventWidening: true,
      };
    const syllable = /^[가-힣]$/.test(text) ? sourceAt(shape.id, glyph.text, glyph.unit) : null;
    // A saved height can still include an extra line from the original
    // font. Preserve both the syllables and the spaces used for wrapping.
    const source = text === ' ' ? sourceAt(shape.id, glyph.text, glyph.unit) : syllable;
    if (
      !paragraph.drawingText &&
      mediumBatangEm(content.format, source, shape, paragraph, text) !== null &&
      metrics.horizontalScale(shape.id, glyph.text, glyph.unit) < 1
    ) {
      const percent = metrics.spacingPercent(shape.id, glyph.text, glyph.unit);
      const advance = percent < 0 ? printedAdvance(width, percent) : null;
      if (advance !== null) return { width, advance, preventWidening: true };
    }
    const gulimSyllable = usesGulimCheFallback(content.format, syllable);
    if (
      !paragraph.drawingText &&
      compressedMalgunCell(content.format, syllable, shape, metrics, glyph.text, glyph.unit)
    ) {
      const advance = printedAdvance(
        width,
        metrics.spacingPercent(shape.id, glyph.text, glyph.unit),
      );
      if (advance !== null) return { width, advance, fitGlyph: true };
    }
    if (
      gulimSyllable ||
      (text === '*' &&
        !shape.italic &&
        !paragraph.drawingText &&
        malgunCellStar(content.format, sourceAt(shape.id, glyph.text, glyph.unit))) ||
      (text === '∙' && malgunListGlyph(content.format, sourceAt, shape, paragraph, unit, text))
    )
      return {
        width,
        advance: metrics.characterAdvance(shape.id, glyph.text, glyph.unit, width),
        fitGlyph: true,
        preventWidening: gulimSyllable,
      };
    // Keep the printed letter width when a cell is measured again to fit the saved table height.
    if (/^[A-Za-z]$/.test(text)) {
      const source = sourceAt(shape.id, glyph.text, glyph.unit);
      if (usesKoPubDotum(content.format, source) || usesGulimCheFallback(content.format, source))
        return {
          width,
          advance: metrics.characterAdvance(shape.id, glyph.text, glyph.unit, width),
        };
    }
    return hftCellSpacing(content.format, sourceAt, metrics, shape, glyph, width);
  };
  resolve.characterAdvance = (paragraph, unit, kind, width) => {
    if (kind !== 'text') return width;
    const glyph = glyphSource(paragraph, unit, kind);
    const shape = shapeAt(paragraph, unit, kind);
    const ch = glyph.text?.[glyph.unit];
    // Mac Viewer rounds the printed width before computing the gap.
    // Keep the measured ink width separate from this cursor movement.
    const lower = shape?.height === 1200 && shape.bold === false && /^[a-z]$/.test(ch);
    if (
      !paragraph.tableCell &&
      !paragraph.drawingText &&
      shape?.italic === false &&
      (lower || /^[가-힣0-9.,()? ]$/.test(ch))
    ) {
      const source = sourceAt(shape.id, glyph.text, glyph.unit);
      if (
        (source?.language === 'hangul' &&
          /^[가-힣]$/.test(ch) &&
          bodyHumanDotumEm(
            content.format,
            sourceAt,
            metrics,
            shape,
            source,
            glyph.text,
            glyph.unit,
            ch,
          ) !== null &&
          metrics.horizontalScale(shape.id, glyph.text, glyph.unit, Infinity) === 1) ||
        (mediumBatangEm(content.format, source, shape, paragraph, ch) !== null &&
          metrics.horizontalScale(shape.id, glyph.text, glyph.unit, Infinity) <= 1) ||
        (ch !== '?' &&
          ((!lower && bodySinmyeongjo(content.format, sourceAt, source, shape)) ||
            (source?.name === '바탕' && externalGothicTtf(content.format, source, 0))))
      ) {
        const advance = printedAdvance(
          width,
          metrics.spacingPercent(shape.id, glyph.text, glyph.unit),
        );
        if (advance !== null) return advance;
      }
    }
    return metrics.characterAdvance(shape?.id, glyph.text, glyph.unit, width);
  };
  resolve.script = script;
  /** The way down from the line to the letter. Lines under the text keep their place. */
  resolve.letterShift = (paragraph, unit) => {
    const shape = shapeAt(paragraph, unit, 'text'),
      size = points(shape);
    const glyph = glyphSource(paragraph, unit, 'text');
    return size === null
      ? 0
      : metrics.position(shape.id, glyph.text, glyph.unit) * size * (96 / 72) || 0;
  };
  resolve.emphasis = (paragraph, unit) =>
    emphasisMarks.size ? (emphasisMarks.get(shapeAt(paragraph, unit, 'text')?.id) ?? null) : null;
  resolve.relief = (paragraph, unit, kind = 'text') =>
    kind !== 'text' || paragraph?.text?.[unit] === '\ufffc'
      ? null
      : characterReliefStyle(
          effects.get(shapeAt(paragraph, unit, kind)?.id),
          resolve(paragraph, unit, kind),
        );
  resolve.shadow = (paragraph, unit, kind = 'text') =>
    !shadows.size || kind !== 'text' || paragraph?.text?.[unit] === '\ufffc'
      ? null
      : characterShadowStyle(
          shadows.get(shapeAt(paragraph, unit, kind)?.id),
          resolve(paragraph, unit, kind),
        );
  resolve.outlineStyle = (paragraph, unit, kind = 'text') =>
    kind !== 'text' || paragraph?.text?.[unit] === '\ufffc'
      ? null
      : characterOutlineStyle(
          outlines.get(shapeAt(paragraph, unit, kind)?.id),
          resolve(paragraph, unit, kind),
        );
  resolve.outline = (paragraph, unit, kind = 'text') =>
    resolve.outlineStyle(paragraph, unit, kind)?.kind ?? null;
  resolve.documentMetrics = usesDocumentFontMetrics(content.format);
  resolve.fontHeight = (paragraph, unit, kind = 'text') => {
    const size = points(shapeAt(paragraph, unit, kind));
    return size === null
      ? 20
      : usesDocumentFontMetrics(content.format) || paragraph?.drawingText || paragraph?.tableCell
        ? size * (96 / 72)
        : Math.max(20, size * (96 / 72) * 1.25);
  };
  /** Where the font makes the line higher than its letters, `{ height, ascent }` in pixels. */
  resolve.fontLine = (paragraph, unit) => {
    if (!resolve.documentMetrics || paragraph?.paragraphShape?.fontLineHeight !== true) return null;
    const shape = shapeAt(paragraph, unit, 'text'),
      line = fontLine(paragraph, unit, shape?.id);
    if (!line) return null;
    const size = resolve.fontHeight(paragraph, unit);
    return { height: line.height * size, ascent: line.ascent * size };
  };
  resolve.markerEm = (paragraph, unit) => letterSize(paragraph, unit, 'paragraph-marker');
  resolve.color = (paragraph, unit, kind = 'text') => {
    const color = colors.get(shapeAt(paragraph, unit, kind)?.id);
    return Number.isInteger(color) && color >= 0 && color <= 0xffffff
      ? `#${color.toString(16).padStart(6, '0')}`
      : null;
  };
  resolve.underline = (paragraph, unit) => {
    const id = shapeAt(paragraph, unit, 'text')?.id;
    return underlineStyle(underlines.get(id), underlineStyles.get(id));
  };
  resolve.shade = (paragraph, unit, kind = 'text') => {
    const shade = shades.get(shapeAt(paragraph, unit, kind)?.id);
    return shade?.state === 'color' &&
      Number.isInteger(shade.color) &&
      shade.color >= 0 &&
      shade.color <= 0xffffff
      ? `#${shade.color.toString(16).padStart(6, '0')}`
      : null;
  };
  resolve.hasBorders = borders.size > 0;
  resolve.border = (paragraph, unit) => borders.get(shapeAt(paragraph, unit, 'text')?.id) ?? null;
  resolve.strike = (paragraph, unit) => {
    const id = shapeAt(paragraph, unit, 'text')?.id;
    return strikeStyle(strikes.get(id), strikeStyles.get(id));
  };
  return resolve;
}
