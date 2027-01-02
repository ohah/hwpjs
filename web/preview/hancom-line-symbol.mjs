import { createCharacterFontSource, externalHft } from './character-font-display.mjs';
import { externalGothicTtf } from './measured-font-width.mjs';
import { canvasFontSize } from './canvas-font-size.mjs';
import { compositionAt } from './character-composition-content.mjs';
import { compositionPlan } from './character-composition-paint.mjs';
import { oldHangulSyllable } from './old-hangul-glyph.mjs';
// Signs in a plane of their own that only the fonts of Hancom Office have, with the character that
// shows the same. Saved first pages show the arrow and the name of the company. The brackets and
// quotes stand around titles and quoted words in the documents.
const SIGNS = new Map([
  [0xf02fc, '►'],
  [0xf0852, '“'],
  [0xf0853, '”'],
  [0xf0854, '『'],
  [0xf0855, '』'],
  // Standalone signs. Inside a compose control these codes are digit pieces
  // with a different numbering, handled by compositionPlan instead.
  ...[...'⓪①②③④⑤⑥⑦⑧⑨'].map((digit, index) => [0xf0288 + index, digit]),
  ...[...'한글과컴퓨터'].map((letter, index) => [0xf03ef + index, letter]),
]);
// The end of a text, and the key that ends a line.
const FRAMED_END = 0xf00c1,
  ENTER_KEY = 0xf03a0;
// Model text and UTF-16 units stay untouched by display projections.
export function createHancomLineSymbol(content) {
  const sourceAt = createCharacterFontSource(content);
  let places;
  // Few documents have such a symbol, so the list waits for the first.
  const inBody = (key) =>
    (places ??= new Set(
      (content.format === 'hwp5' ? content.currentParagraphFlows : content.paragraphFlows)
        ?.filter((row) => row.host === 'body' && row.top_level === true)
        .map((row) => `${row.section}:${row.paragraph}`) ?? [],
    )).has(key);
  const metrics = new Map((content.characterFontMetrics ?? []).map((row) => [row.id, row.values]));
  return (resolveShape, resolveFont, paragraph, unit, kind, text) => {
    if (
      !['hwp5', 'hwpx'].includes(content.format) ||
      kind !== 'text' ||
      typeof paragraph?.text !== 'string' ||
      !Number.isSafeInteger(unit) ||
      unit < 0 ||
      unit >= paragraph.text.length
    )
      return null;
    const code = paragraph.text.codePointAt(unit);
    const composition = code === 0xfffc ? compositionAt(paragraph, unit) : null;
    if (composition) {
      const size = canvasFontSize(resolveFont(paragraph, unit, kind));
      return size && text !== ''
        ? { width: size.pixels, composed: compositionPlan(composition, size.pixels) }
        : null;
    }
    const syllable = oldHangulSyllable(text);
    if (syllable) {
      const size = canvasFontSize(resolveFont(paragraph, unit, kind));
      return size && paragraph.text.startsWith(text, unit)
        ? { width: size.pixels, composed: { em: size.pixels, syllable } }
        : null;
    }
    // U+F09F can occur in the text itself, outside the bullet definition.
    // The Viewer prints a Wingdings dot with a 0.458 em advance here.
    if (code === 0xf09f && text === '\uf09f' && (paragraph.tableCell || paragraph.drawingText)) {
      const shape = resolveShape(paragraph, unit, kind);
      if (shape?.bold !== false || shape.italic !== false) return null;
      const source = sourceAt(shape.id, paragraph.text, unit);
      if (
        source?.language !== 'other' ||
        !(
          (source.name === '한컴돋움' && externalGothicTtf(content.format, source, 0)) ||
          (hancomSymbolFont(content.format, source, '한양신명조') &&
            externalHft(content.format, source))
        )
      )
        return null;
      const em = canvasFontSize(resolveFont(paragraph, unit, kind))?.pixels;
      return em
        ? {
            width: em * 0.458,
            dots: {
              round: true,
              count: 1,
              step: 0,
              left: em * 0.084,
              top: em * 0.345,
              size: em * 0.29,
            },
          }
        : null;
    }
    // Wingdings 0xA0 is a small filled square in the printed line.
    // Keep the private-use character in the source and in the PDF text layer.
    if (code === 0xf0a0 && text === '\uf0a0') {
      const shape = resolveShape(paragraph, unit, kind);
      if (
        paragraph.tableCell ||
        paragraph.drawingText ||
        shape?.bold !== false ||
        shape.italic !== false
      )
        return null;
      const source = sourceAt(shape.id, paragraph.text, unit);
      if (
        !hancomSymbolFont(content.format, source, '한양신명조') ||
        !externalHft(content.format, source)
      )
        return null;
      const em = canvasFontSize(resolveFont(paragraph, unit, kind))?.pixels;
      return em
        ? {
            width: em * 0.313,
            dots: { count: 1, left: em * 0.085, top: em * 0.4, step: 0, size: em * 0.143 },
          }
        : null;
    }
    const sign = SIGNS.get(code);
    if (sign || code === FRAMED_END || code === ENTER_KEY) {
      const em = canvasFontSize(resolveFont(paragraph, unit, kind))?.pixels;
      if (!em || text !== String.fromCodePoint(code)) return null;
      // Its room is that of the other signs of this plane.
      if (sign) return { text: sign };
      if (code === ENTER_KEY)
        return { width: 2.3 * em, composed: { em, key: 'Enter↵', room: 2.3 } };
      const frame = 'SHAPE_ROUNDED_RECTANGLE';
      return { width: em, composed: compositionPlan({ text: '끝', frame, sizeSteps: -1 }, em) };
    }
    // One to nine in a square, which only the fonts of Hancom Office have.
    if (code >= 0xf02b1 && code <= 0xf02b9) {
      const size = canvasFontSize(resolveFont(paragraph, unit, kind));
      return size && text === String.fromCodePoint(code)
        ? { width: size.pixels, boxed: { digit: String(code - 0xf02b0), em: size.pixels } }
        : null;
    }
    const seal = code === 0xf012b;
    const doubleRule = code === 0xf0827;
    const corner =
      (code === 0xf0808 || code === 0xf080e) &&
      unit >= 2 &&
      paragraph.text.codePointAt(unit - 2) === 0xf080f;
    if (
      (!seal && !doubleRule && !corner && code !== 0xf080f && code !== 0xf081c) ||
      text !== String.fromCodePoint(code)
    )
      return null;
    const shape = resolveShape(paragraph, unit, kind);
    const smallRule = (code === 0xf080f || doubleRule) && shape?.height === 900;
    if (
      (shape?.bold !== false && !(smallRule && !doubleRule && shape.bold === true)) ||
      shape?.italic !== false ||
      !Number.isInteger(shape.height) ||
      shape.height <= 0
    )
      return null;
    const source = sourceAt(shape.id, paragraph.text, unit),
      metadata = source?.metadata;
    if (doubleRule && !smallRule) return null;
    if (smallRule && source?.name !== '명조') return null;
    const rule =
      smallRule ||
      (code === 0xf080f && ['명조', '한양신명조'].includes(source?.name)) ||
      (corner && source?.name === '명조');
    if (seal || rule || code === 0xf081c) {
      const simpleCell = paragraph.tableCell?.rowSpan === 1 && paragraph.tableCell.columnSpan === 1;
      if (
        (!rule &&
          !inBody(`${paragraph.section}:${paragraph.paragraph}`) &&
          !(seal && simpleCell)) ||
        !hancomSymbolFont(content.format, source, rule ? source.name : '한양신명조') ||
        (rule && !!paragraph.tableCell) ||
        (!smallRule && shape.height !== 1000) ||
        !neutralMetrics(metrics.get(shape.id), rule) ||
        resolveFont.relief?.(paragraph, unit, kind) ||
        resolveFont.outlineStyle?.(paragraph, unit, kind)
      )
        return null;
      const script = resolveFont.script?.(paragraph, unit, kind);
      if (script && script.state !== 'none') return null;
      const size = canvasFontSize(resolveFont(paragraph, unit, kind));
      if (!size) return null;
      if (rule) {
        // In the two Hancom PDFs a run of 85 rules spans 411.35 pt at 10 pt.
        // Paint the adjoining marks continuously, without changing model units.
        const width = 0.484 * size.pixels;
        // 연결한 괘선의 오른쪽 위·아래 모서리도 한 칸을 차지한다.
        // 수평선은 칸의 가운데에서 수직선과 만난다.
        const stroke = 0.042 * size.pixels;
        return {
          width,
          dots: {
            count: doubleRule ? 2 : 1,
            left: 0,
            step: 0,
            ...(doubleRule && { verticalStep: 0.135 * size.pixels }),
            top: (doubleRule ? 0.3925 : 0.46) * size.pixels,
            size: stroke,
            span: corner ? (width + stroke) / 2 : width,
            ...(corner && { turn: (code === 0xf0808 ? 0.5 : -0.46) * size.pixels }),
          },
        };
      }
      return seal ? { width: size.pixels, seal: size.pixels } : dottedLineProjection(size.pixels);
    }
    if (!['한컴바탕', 'Haansoft Batang'].includes(source?.name) || metadata?.substitute !== null)
      return null;
    const selected =
      content.format === 'hwp5'
        ? Number.isInteger(metadata.attributes) &&
          metadata.attributes >= 0 &&
          metadata.attributes <= 255 &&
          (metadata.attributes & 0x9f) === 1
        : metadata.format === 'hwpx' &&
          metadata.font?.face === source.name &&
          metadata.font.type === 'TTF' &&
          ['0', 'false'].includes(metadata.font.isEmbedded) &&
          metadata.font.binaryItemIDRef === null;
    if (!selected) return null;
    const size = canvasFontSize(resolveFont(paragraph, unit, kind));
    return size ? { text: '━', width: size.pixels / 2 } : null;
  };
}

function hancomSymbolFont(format, source, face) {
  const metadata = source?.metadata;
  return (
    source?.name === face &&
    source.language === 'other' &&
    metadata?.substitute === null &&
    (format === 'hwp5'
      ? // Table 20: conversion can omit the default font name (bit 0x20).
        metadata.attributes === 0x62 ||
        (metadata.attributes === 0x42 && metadata.defaultName === null)
      : metadata.format === 'hwpx' &&
        metadata.font?.face === source.name &&
        metadata.font.type === 'HFT' &&
        ['0', 'false'].includes(metadata.font.isEmbedded) &&
        metadata.font.binaryItemIDRef === null)
  );
}

function neutralMetrics(metrics, rule = false) {
  if (!metrics) return false;
  const ratio = rule && metrics.ratio?.[0] === 110 ? 110 : 100;
  return Object.entries({ ratio, spacing: 0, relativeSize: 100, offset: 0 }).every(
    ([key, value]) =>
      Array.isArray(metrics[key]) &&
      metrics[key].length === 7 &&
      metrics[key].every((entry) => entry === value),
  );
}

function dottedLineProjection(em) {
  // The reference has a half-em advance and seven square dots above the line's center.
  const width = em / 2;
  const left = (15 / 512) * width;
  const size = 0.0418 * em;
  return {
    width,
    dots: { count: 7, left, top: 0.40265 * em, size, step: (width - 2 * left - size) / 6 },
  };
}
