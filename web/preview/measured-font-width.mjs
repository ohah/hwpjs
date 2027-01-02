import { boldRoom, documentCharacterAdvance } from './document-character-advance.mjs';
import {
  createCharacterFontLookup,
  externalGothicTtf,
  externalHft,
  externalHftDotum,
  plainHft,
} from './character-font-display.mjs';
import {
  batangBodyWidth,
  batangCellWidth,
  dotumNumericMarks,
  dotumPunctuation,
  hcrBatangWidth,
  hcrDotumWidth,
  bodyHumanDotumEm,
  humanMyeongjoWidth,
  externalBatangPair,
  humanBatang,
} from './hft-cell-spacing.mjs';
import { HFT_ASCII_METRICS } from './hft-ascii-metrics.mjs';
import {
  automaticNumberSource,
  isNoteReference,
  storedAutomaticNumberText,
} from './automatic-number-text.mjs';
import { createCharacterFontMetricDisplay } from './character-font-metric-display.mjs';
import { canvasFontSize } from './canvas-font-size.mjs';

// The Mac Viewer prints these six external KoPub faces at 11.64 pt
// per 12 pt syllable when the document specifies 한컴바탕 as fallback.
function koPubFallback(format, { name, metadata }) {
  if (!/^KoPub(?:바탕|돋움)체 (?:Light|Medium|Bold)$/.test(name)) return false;
  const info = metadata?.typeInfo;
  const substitute = metadata?.substitute;
  if (!substitute || metadata.defaultName) return false;
  if (format === 'hwpx') {
    const font = metadata.font;
    return (
      metadata.format === 'hwpx' &&
      font?.face === name &&
      substitute.face === '한컴바탕' &&
      [font, substitute].every(
        (face) =>
          face.type === 'TTF' && ['0', 'false'].includes(face.isEmbedded) && !face.binaryItemIDRef,
      ) &&
      (info == null ||
        (info.familyType === 'FCAT_UNKNOWN' && info.proportion === '0') ||
        (info.familyType === 'FCAT_GOTHIC' && info.proportion === '3'))
    );
  }
  if (format !== 'hwp5' || substitute.kind !== 1 || substitute.name !== '한컴바탕') return false;
  // 0x80 identifies the substitute, 0x40 adds the optional ten type bytes.
  if (metadata.attributes === 0x81) return info == null;
  return (
    metadata.attributes === 0xc1 &&
    Array.isArray(info) &&
    info.length === 10 &&
    ((info[0] === 2 && info[3] === 3) || (info[0] === 0 && info[3] === 0))
  );
}

// Mac Viewer prints these external faces in HCRDotum even when the
// document nominates HCR Batang as the substitute.
function printsInDotum(format, source, paragraph) {
  const light = source?.name === 'KoPubWorld바탕체 Light';
  if (!light && (source?.name !== '굴림체' || paragraph.tableCell || paragraph.drawingText))
    return false;
  const metadata = source.metadata;
  if (!metadata || metadata.defaultName) return false;
  const { font, typeInfo: info, substitute } = metadata;
  if (format === 'hwpx') {
    const external = (face) =>
      face?.type === 'TTF' && ['0', 'false'].includes(face.isEmbedded) && !face.binaryItemIDRef;
    if (metadata.format !== format || font?.face !== source.name || !external(font)) return false;
    return substitute === null
      ? light &&
          info?.familyType === 'FCAT_UNKNOWN' &&
          info.weight === '3' &&
          info.proportion === '0'
      : substitute?.face === 'HCR Batang' && external(substitute) && info == null;
  }
  if (format !== 'hwp5') return false;
  return substitute === null
    ? light &&
        metadata.attributes === 0x41 &&
        Array.isArray(info) &&
        info.length === 10 &&
        info[0] === 0 &&
        info[2] === 3 &&
        info[3] === 0
    : metadata.attributes === 0x81 &&
        substitute?.kind === 1 &&
        substitute.name === 'HCR Batang' &&
        info == null;
}

// Additional MacRoman advances in the printed GulimChe body, per em.
const gulimMarks = {
  '!': 0.333,
  '"': 0.339,
  '#': 0.686,
  $: 0.626,
  "'": 0.26,
  '<': 0.6,
  '=': 0.534,
  '>': 0.6,
  '@': 0.865,
  '`': 0.373,
};

// In this external Gothic HFT, ASCII is proportional in Viewer.
// The syllables retain the full square used for the Korean runs.
function gothicAscii(format, source, text) {
  if (source?.name !== '고딕' || text.charCodeAt(0) > 0x7f || !externalHft(format, source))
    return false;
  const info = source.metadata.typeInfo;
  return format === 'hwpx'
    ? info?.familyType === 'FCAT_GOTHIC' && info.weight === '0' && info.proportion === '0'
    : source.metadata.attributes === 0x42 && info[0] === 2 && info[2] === 0 && info[3] === 0;
}

// Mac 한글 Viewer가 외부 고딕 HFT 대신 인쇄한 HCRDotum의 ASCII 폭.
// 기존 영문 폭 표에 없는 기호만 보충한다.
const gothicSigns = {
  '!': 0.333,
  '"': 0.339,
  '#': 0.686,
  $: 0.626,
  '&': 0.761,
  "'": 0.26,
  '<': 0.6,
  '=': 0.534,
  '>': 0.6,
  '@': 0.865,
  '\\': 0.373,
  '^': 0.562,
  '`': 0.373,
  '{': 0.372,
  '|': 0.342,
  '}': 0.372,
};

// These unembedded TTF faces print in HCRDotum in Mac Hancom Viewer.
// A declared substitute or a different classification uses its own policy.
export function usesKoPubDotum(format, source) {
  if (!source) return false;
  const { name, metadata } = source;
  if (
    !/^KoPub돋움체 (?:Light|Medium|Bold)$/.test(name) ||
    metadata?.substitute !== null ||
    metadata.defaultName
  )
    return false;
  const info = metadata.typeInfo;
  if (format === 'hwpx') {
    const font = metadata.font;
    return (
      metadata.format === 'hwpx' &&
      font?.face === name &&
      font.type === 'TTF' &&
      ['0', 'false'].includes(font.isEmbedded) &&
      !font.binaryItemIDRef &&
      info?.familyType === 'FCAT_GOTHIC' &&
      info.proportion === '3'
    );
  }
  return (
    format === 'hwp5' &&
    metadata.attributes === 0x41 &&
    Array.isArray(info) &&
    info.length === 10 &&
    info[0] === 2 &&
    info[3] === 3
  );
}

// A triangle marks a decrease in numeric tables. It occupies the same
// advance as a Hangul syllable in the printed Malgun fallback.
function triangleAmount(text) {
  return /^\(△(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?\)$/.test(text);
}

export function createTriangleAmountLookup() {
  // The letter cache needs the classification even on a cache hit. Avoid
  // rescanning an entire numeric cell for every glyph in the same run.
  let previous;
  let hadColumn;
  let amount = false;
  return (paragraph) => {
    const text = paragraph.text;
    // HWP5 keeps a column declaration in the editable units. HWPX has
    // the same control outside the text. Never skip an unowned object.
    const mark =
      text?.[0] === '\ufffc' && paragraph.structuralAnchors?.length === 1
        ? paragraph.structuralAnchors[0]
        : null;
    const column =
      mark?.kind === 'column' &&
      mark.unit === 0 &&
      mark.paragraph === paragraph.paragraph &&
      Number.isSafeInteger(mark.control_node) &&
      mark.control_node >= 0;
    if (text !== previous || column !== hadColumn) {
      previous = text;
      hadColumn = column;
      amount = triangleAmount(column ? text.slice(1) : text);
    }
    return amount;
  };
}

// Viewer prints the leading dot operator and the syllables of these
// Malgun Gothic lists in HCRDotum. Both language references matter.
function malgunFace(format, source) {
  if (source?.name !== '맑은 고딕' || source.metadata?.substitute !== null) return false;
  const { font, typeInfo: info, attributes, defaultName } = source.metadata;
  if (defaultName) return false;
  if (format === 'hwpx')
    return (
      source.metadata.format === format &&
      font?.face === source.name &&
      font.type === 'TTF' &&
      ['0', 'false'].includes(font.isEmbedded) &&
      !font.binaryItemIDRef &&
      info?.familyType === 'FCAT_GOTHIC' &&
      info.proportion === '3'
    );
  return (
    format === 'hwp5' &&
    attributes === 0x41 &&
    Array.isArray(info) &&
    info.length === 10 &&
    info[0] === 2 &&
    info[3] === 3
  );
}

export function malgunListGlyph(format, sourceAt, shape, paragraph, unit, text) {
  if (
    !paragraph?.tableCell ||
    paragraph.text?.[0] !== '∙' ||
    shape?.bold !== false ||
    shape.italic !== false ||
    !((text === '∙' && unit === 0) || /^[가-힣]$/.test(text))
  )
    return false;
  return (
    malgunFace(format, sourceAt(shape.id, '∙', 0)) &&
    malgunFace(format, sourceAt(shape.id, '가', 0))
  );
}

export { externalGothicTtf };

// When DotumChe is missing, Viewer prints this monospaced TTF with
// HCRDotum. Preserve other faces, substitutes and embedded font metrics.
function dotumCheFallback(format, { metadata }, text) {
  const info = metadata?.typeInfo;
  if (!info || metadata.substitute !== null) return null;
  if (format === 'hwpx') {
    const font = metadata.font;
    if (
      metadata.format !== 'hwpx' ||
      font?.type !== 'TTF' ||
      font.face !== '돋움체' ||
      !['0', 'false'].includes(font.isEmbedded) ||
      font.binaryItemIDRef ||
      info.familyType !== 'FCAT_GOTHIC' ||
      info.proportion !== '9'
    )
      return null;
  } else if (
    ![65, 97].includes(metadata.attributes) ||
    !Array.isArray(info) ||
    info.length !== 10 ||
    info[0] !== 2 ||
    info[3] !== 9 ||
    (metadata.defaultName && metadata.defaultName !== 'DotumChe')
  )
    return null;
  if (/^[가-힣]$/.test(text)) return 0.97;
  if (/^[0-9]$/.test(text)) return 0.55;
  if (text === '·') return 0.294;
  return dotumPunctuation[text] ?? null;
}

// On macOS these two unspecified, external TTF faces print with
// HCR metrics. The HFT namesakes use a different set of widths.
function plainHanyangTtf(format, source) {
  const meta = source?.metadata;
  if (
    !meta ||
    (source.name !== '한양신명조' && source.name !== '한양중고딕') ||
    meta.substitute != null ||
    meta.defaultName ||
    meta.typeInfo != null
  )
    return false;
  if (format === 'hwp5') return meta.attributes === 1;
  const face = meta.font;
  return (
    format === 'hwpx' &&
    meta.format === format &&
    face?.face === source.name &&
    face.type === 'TTF' &&
    ['0', 'false'].includes(face.isEmbedded) &&
    !face.binaryItemIDRef
  );
}

// Mac Viewer substitutes HCRDotum for this external fixed-pitch face.
export const usesGulimCheFallback = (format, source) =>
  source?.name === '굴림체' && externalGothicTtf(format, source, 9, 6);

// A table can retain the height of a wrapped approval date after font
// substitution. Use the same printed face for the label and its digits.
export const gulimCellLabel = (format, source, shape, text) =>
  shape.height === 900 &&
  !shape.italic &&
  !shape.bold &&
  source?.name === '굴림' &&
  /^[가-힣0-9/ ]$/.test(text) &&
  externalGothicTtf(format, source, 0);

export const malgunCellStar = (format, source) =>
  source?.language === 'latin' &&
  source.name === '맑은 고딕' &&
  externalGothicTtf(format, source, 3, 5);

export function compressedMalgunCell(format, source, shape, metrics, text, unit) {
  if (source?.name !== '맑은 고딕' || shape.italic) return false;
  const spacing = metrics.spacingPercent(shape.id, text, unit);
  return (
    spacing < 0 &&
    spacing >= -50 &&
    metrics.horizontalScale(shape.id, text, unit) < 1 &&
    externalGothicTtf(format, source, 3, 5)
  );
}

export const yoonGothicCell = (format, source) =>
  source?.name === '한컴 윤고딕 230' && externalGothicTtf(format, source, 3, 6);

export function printedBatangCell(format, sourceAt, shape) {
  if (
    (shape.height !== 1000 && shape.height !== 1200) ||
    shape.bold !== false ||
    shape.italic !== false
  )
    return false;
  const matches = (source) => source?.name === '바탕' && externalGothicTtf(format, source, 0);
  return matches(sourceAt(shape.id, '가', 0)) && matches(sourceAt(shape.id, '0', 0));
}

// The Mac Viewer prints this external HFT with Batang advances. A mark
// belongs here only when it inherits Hangul from the surrounding text.
export function mediumBatangEm(format, source, shape, paragraph, ch) {
  if (
    source?.name !== '신명 중명조' ||
    source.language !== 'hangul' ||
    shape.bold !== false ||
    shape.italic !== false ||
    !externalHft(format, source)
  )
    return null;
  if (/^[가-힣]$/.test(ch)) return hcrBatangWidth(ch);
  if ((paragraph.tableCell && ch !== ' ') || paragraph.drawingText) return null;
  return /^[.,()? ]$/.test(ch) ? hcrBatangWidth(ch) : null;
}

export function createMeasuredFontWidth(
  content,
  metrics = createCharacterFontMetricDisplay(content),
  isTriangleAmount = createTriangleAmountLookup(),
) {
  const { sourceAt, usesBatang } = createCharacterFontLookup(content);
  const haansoft = (id, script, face) => {
    const source = sourceAt(id, script, 0);
    return source?.name === face && externalGothicTtf(content.format, source, 0);
  };
  // The number of a note or of the page is shown in the place of its mark.
  const numberWidth = (shape, text, cssFont) => {
    let em = 0;
    for (let at = 0; at < text.length; at++) {
      const source = sourceAt(shape.id, text, at),
        advance = documentCharacterAdvance(text[at], source);
      if (advance === null) return null;
      em += advance + (shape.bold === true ? boldRoom(source, text[at]) : 0);
    }
    const css = typeof cssFont === 'function' ? cssFont() : cssFont;
    return canvasFontSize(css)?.pixels * em || null;
  };
  return (shape, paragraph, unit, kind, text, cssFont, glyph) => {
    // In this 9 pt pair the reference uses three quarters of the body
    // em on a four-unit grid. The retained number in the note is full size.
    if (
      shape?.height === 900 &&
      shape.bold === true &&
      shape.italic === false &&
      !paragraph?.tableCell &&
      !paragraph?.drawingText &&
      /^[가-힣][0-9]+）$/.test(text) &&
      storedAutomaticNumberText(automaticNumberSource(paragraph, unit, kind)) === text &&
      haansoft(shape.id, '0', 'Haansoft Batang')
    ) {
      const digits = (text.length - 2) * 0.55;
      if (isNoteReference(paragraph, unit, kind) && haansoft(shape.id, '가', 'Haansoft Dotum')) {
        const em = Math.round((shape.height * 0.75) / 4) * 4;
        return (em / 75) * (1 + digits + 0.97);
      }
      // HWP5 retains the endnote number (kind 2) as a text control,
      // whereas HWPX can expose it as a separate paragraph prefix.
      const noteNumber =
        kind === 'number-prefix' ||
        (content.format === 'hwp5' &&
          kind === 'text' &&
          paragraph.automaticNumbers?.some((n) => n.unit === unit && n.hwp5Source?.kind === 2));
      if (noteNumber && haansoft(shape.id, '가', 'Haansoft Batang'))
        return (shape.height / 75) * (0.97 * 2 + digits);
    }
    // The boxed and circled numbers that Hancom Office keeps in a plane of its own fill a square.
    if (/^[\u{f0000}-\u{ffffd}]$/u.test(text) && paragraph?.text?.startsWith(text, unit))
      return numberWidth(shape, '①', cssFont);
    if (
      ['hwp5', 'hwpx'].includes(content.format) &&
      ((kind === 'text' && paragraph?.text?.[unit] === '\ufffc') ||
        (kind === 'number-prefix' && automaticNumberSource(paragraph, unit, kind))) &&
      typeof text === 'string' &&
      /^[0-9a-zA-Z*)(.]+$/.test(text) &&
      shape?.height > 0
    )
      return numberWidth(shape, text, cssFont);
    if (
      !['hwp5', 'hwpx'].includes(content.format) ||
      kind !== 'text' ||
      typeof text !== 'string' ||
      text.length !== 1 ||
      text !== paragraph?.text?.[unit] ||
      !Number.isInteger(shape?.height) ||
      shape.height <= 0
    )
      return null;
    const pixels = () =>
      canvasFontSize(typeof cssFont === 'function' ? cssFont() : cssFont)?.pixels;
    const source = sourceAt(shape.id, glyph?.text ?? paragraph.text, glyph?.unit ?? unit);
    // The punctuation inherits Hangul for editing but prints in HCRBatang.
    if (
      source?.name === 'Haansoft Dotum' &&
      shape.height === 900 &&
      shape.bold === true &&
      shape.italic === false &&
      !paragraph.tableCell &&
      !paragraph.drawingText &&
      /^[.,?]$/.test(text) &&
      externalGothicTtf(content.format, source, 0) &&
      haansoft(shape.id, '0', 'Haansoft Batang')
    )
      return pixels() * (text === '?' ? 0.55 : 0.32) || null;
    if (
      (paragraph.tableCell || (!paragraph.drawingText && source?.name === '한양중고딕')) &&
      shape.bold === false &&
      shape.italic === false &&
      plainHanyangTtf(content.format, source)
    ) {
      if (/^[가-힣]$/.test(text)) return pixels() * 0.97 || null;
      if (paragraph.tableCell) {
        if (/^[0-9]$/.test(text)) return pixels() * 0.55 || null;
        if (/^[.,()]$/.test(text)) return pixels() * dotumPunctuation[text] || null;
      } else if (/^[·:*]$/.test(text)) return pixels() * hcrDotumWidth(text) || null;
    }
    if (
      !paragraph.tableCell &&
      !paragraph.drawingText &&
      (source?.name === '바탕' || source?.name === 'Haansoft Batang') &&
      shape.italic === false &&
      externalGothicTtf(content.format, source, 0)
    ) {
      if (source.name === '바탕' && shape.bold === false) {
        if (shape.height === 1200 && text === '°') return pixels() * 0.29 || null;
        if (/^[A-Z"]$/.test(text) || (shape.height === 1200 && /^[a-z;]$/.test(text)))
          return pixels() * hcrBatangWidth(text) || null;
      }
      if (/^[가-힣]$/.test(text)) return pixels() * 0.97 || null;
      if (/^[.,()]$/.test(text)) return pixels() * 0.32 || null;
      if (/^[0-9]$/.test(text)) return pixels() * 0.55 || null;
    }
    if (
      paragraph.tableCell &&
      !paragraph.drawingText &&
      !shape.bold &&
      !shape.italic &&
      source?.name === '맑은 고딕' &&
      isTriangleAmount(paragraph) &&
      externalGothicTtf(content.format, source, 3, 5)
    ) {
      const em = text === '△' ? 0.97 : hcrDotumWidth(text);
      if (em !== null) return pixels() * em || null;
    }
    // In body text, the external Malgun numeric runs use HCRDotum.
    // A comma in prose retains the punctuation metrics of its own run.
    if (
      !paragraph.tableCell &&
      !paragraph.drawingText &&
      source?.name === '맑은 고딕' &&
      (/^[0-9]$/.test(text) ||
        (text === ',' &&
          /[0-9]/.test(paragraph.text[unit - 1]) &&
          /[0-9]/.test(paragraph.text[unit + 1]))) &&
      malgunFace(content.format, source)
    )
      return pixels() * hcrDotumWidth(text) || null;
    if (
      (source?.name === '한컴 고딕' && externalGothicTtf(content.format, source, 0, 5)) ||
      (source?.name === 'HYSinMyeongJo-Medium' &&
        !paragraph.drawingText &&
        externalGothicTtf(content.format, source, 0)) ||
      usesGulimCheFallback(content.format, source) ||
      (paragraph.tableCell &&
        !paragraph.drawingText &&
        compressedMalgunCell(
          content.format,
          source,
          shape,
          metrics,
          glyph?.text ?? paragraph.text,
          glyph?.unit ?? unit,
        )) ||
      (paragraph.tableCell && yoonGothicCell(content.format, source)) ||
      (paragraph.tableCell &&
        source?.name === '한컴산뜻돋움' &&
        externalGothicTtf(content.format, source, 0, 0))
    ) {
      const em = text === ' ' ? 0.5 : hcrDotumWidth(text);
      if (em !== null) {
        const width = pixels() * em;
        const scale = metrics.horizontalScale(
          shape.id,
          glyph?.text ?? paragraph.text,
          glyph?.unit ?? unit,
        );
        // The last syllable of an uncompressed GulimChe cell occupies
        // its whole ink width, rounded to the nearest four HWP units.
        if (
          paragraph.tableCell &&
          scale === 1 &&
          /^[가-힣]$/.test(text) &&
          usesGulimCheFallback(content.format, source)
        ) {
          const steps = Math.round((width * 75) / 4 + 1e-8);
          if (steps > 0) return (steps * 4) / 75;
        }
        // A compressed TTF run uses whole four-unit steps after scaling.
        // The caller applies horizontal scale to the returned advance once.
        if (scale < 1) {
          const steps = Math.floor((width * scale * 75) / 4 + 1e-8);
          if (steps > 0) return (steps * 4) / 75 / scale;
        }
        return width || null;
      }
    }
    const label =
      paragraph.tableCell &&
      !paragraph.drawingText &&
      gulimCellLabel(content.format, source, shape, text) &&
      metrics.horizontalScale(shape.id, paragraph.text, unit) === 1 &&
      metrics.spacingPercent(shape.id, paragraph.text, unit) === 0;
    // External Gulim and Malgun table cells print the HCRDotum asterisk.
    const dotumStar =
      text === '*' &&
      source?.language === 'latin' &&
      !paragraph.drawingText &&
      !shape.italic &&
      ((source.name === '굴림' && externalGothicTtf(content.format, source, 0)) ||
        (paragraph.tableCell && malgunCellStar(content.format, source)));
    // Viewer uses HCRDotum for these external faces.
    if (
      label ||
      dotumStar ||
      (source?.name === 'Batang' &&
        shape.italic === false &&
        externalGothicTtf(content.format, source, 0)) ||
      (source?.name === '함초롬돋움' &&
        !paragraph.tableCell &&
        !paragraph.drawingText &&
        externalGothicTtf(content.format, source, 4, 5)) ||
      printsInDotum(content.format, source, paragraph) ||
      gothicAscii(content.format, source, text)
    ) {
      const gulim = source.name === '굴림체';
      if (
        source.name === '고딕' &&
        !paragraph.tableCell &&
        !paragraph.drawingText &&
        shape.height === 1000 &&
        !shape.bold &&
        !shape.italic &&
        metrics.horizontalScale(shape.id, paragraph.text, unit) === 1 &&
        metrics.spacingPercent(shape.id, paragraph.text, unit) === 0
      ) {
        const em = text === ' ' && shape.useFontSpace === true ? 0.3 : gothicSigns[text];
        if (em !== undefined) {
          const steps = Math.round((pixels() * 75 * em) / 4 + 1e-8);
          if (steps > 0) return (steps * 4) / 75;
        }
      }
      // 일반 빈칸과 글꼴 빈칸의 폭은 각각 0.5 em과 0.3 em이다.
      // 인쇄할 때 장평을 적용한 폭을 4 HWPUNIT 단위로 반올림한다.
      if (
        source.name === 'KoPubWorld바탕체 Light' &&
        !paragraph.tableCell &&
        !paragraph.drawingText &&
        shape.height === 1000 &&
        !shape.bold &&
        !shape.italic &&
        metrics.horizontalScale(shape.id, paragraph.text, unit) === 0.95 &&
        metrics.spacingPercent(shape.id, paragraph.text, unit) === 0
      ) {
        let advance = hcrDotumWidth(text);
        if (text === ' ') advance = shape.useFontSpace === true ? 0.3 : 0.5;
        else if (/^[①-⑳㉠-㉭]$/u.test(text)) advance = 0.97;
        if (advance !== null) {
          const steps = Math.round((pixels() * 75 * 0.95 * advance) / 4 + 1e-8);
          // 실제 장평은 호출자가 적용한다.
          if (steps > 0) return (steps * 4) / 75 / 0.95;
        }
      }
      const em = hcrDotumWidth(text) ?? (gulim ? (gulimMarks[text] ?? null) : null);
      if (
        (label || dotumStar || (gulim && !shape.bold)) &&
        (em !== null || text === ' ') &&
        !shape.italic &&
        metrics.horizontalScale(shape.id, paragraph.text, unit) === 1 &&
        (metrics.spacingPercent(shape.id, paragraph.text, unit) === 0 ||
          (dotumStar && source.name === '맑은 고딕'))
      ) {
        // Viewer first truncates the height to four-unit steps. Half spaces
        // discard the odd step, while printed glyphs round to the nearest step.
        const height = Math.floor((pixels() * 75) / 4 + 1e-8);
        const steps = text === ' ' ? Math.floor(height / 2) : Math.round(height * em + 1e-8);
        if (steps > 0) return (steps * 4) / 75;
      }
      if (em !== null) return pixels() * em || null;
    }
    if (source?.name === '휴먼명조' && (paragraph.tableCell || !paragraph.drawingText)) {
      const em = humanMyeongjoWidth(content.format, sourceAt, source, shape, text);
      if (em !== null) return pixels() * em || null;
      if (!paragraph.tableCell) {
        const body = bodyHumanDotumEm(
          content.format,
          sourceAt,
          metrics,
          shape,
          source,
          glyph?.text ?? paragraph.text,
          glyph?.unit ?? unit,
          text,
        );
        if (body !== null) return pixels() * body || null;
      }
    }
    if (paragraph.tableCell) {
      // In regular 10 and 12 pt 바탕 cells the Viewer prints the same face
      // for Hangul and the number at the start of the line.
      if (
        source?.name === '바탕' &&
        !paragraph.drawingText &&
        /^[가-힣0-9.,()]$/.test(text) &&
        printedBatangCell(content.format, sourceAt, shape)
      )
        return pixels() * hcrBatangWidth(text) || null;
      // The period in "1.개인정보" can inherit either script. Require
      // the same external face on both sides of the language boundary.
      if (
        source?.name === '한컴바탕' &&
        shape.bold === false &&
        shape.italic === false &&
        /^[0-9.]$/.test(text) &&
        haansoft(shape.id, '가', '한컴바탕') &&
        haansoft(shape.id, '0', '한컴바탕')
      )
        return pixels() * hcrBatangWidth(text) || null;
      if (
        source?.name === '한컴바탕' &&
        source.language === 'hangul' &&
        /^[가-힣]$/.test(text) &&
        externalGothicTtf(content.format, source, 0)
      )
        return pixels() * 0.97 || null;
      if (
        source?.name === '바탕체' &&
        shape.bold === false &&
        shape.italic === false &&
        externalGothicTtf(content.format, source, 9)
      ) {
        const em = text === '･' ? 0.485 : hcrDotumWidth(text);
        if (em !== null) return pixels() * em || null;
      }
      if (malgunListGlyph(content.format, sourceAt, shape, paragraph, unit, text))
        return pixels() * 0.97 || null;
      const em = batangCellWidth(content.format, sourceAt, source, shape, text);
      if (em !== null) return pixels() * em || null;
    }
    if (!paragraph.tableCell && !paragraph.drawingText) {
      const em = batangBodyWidth(content.format, sourceAt, source, shape, text);
      if (em !== null) return pixels() * em || null;
    }
    // 한컴돋움 외부 TTF의 별표는 인쇄 PDF에서 583/1000 em이다.
    if (
      text === '*' &&
      source?.language === 'latin' &&
      source.name === '한컴돋움' &&
      ((content.format === 'hwp5' && externalGothicTtf(content.format, source, 0)) ||
        (content.format === 'hwpx' &&
          source.metadata?.format === 'hwpx' &&
          source.metadata.font?.type === 'TTF' &&
          source.metadata.font.face === source.name &&
          ['0', 'false'].includes(source.metadata.font.isEmbedded) &&
          !source.metadata.font.binaryItemIDRef &&
          source.metadata.substitute == null &&
          source.metadata.typeInfo?.familyType === 'FCAT_GOTHIC' &&
          source.metadata.typeInfo.proportion === '0'))
    )
      return pixels() * 0.583 || null;
    if (
      source?.language === 'hangul' &&
      source.name === '휴먼명조' &&
      humanBatang(content.format, source, text)
    )
      return pixels() * (/^[가-힣]$/.test(text) ? 0.97 : 0.32) || null;
    if (
      source?.language === 'hangul' &&
      /^[가-힣]$/.test(text) &&
      koPubFallback(content.format, source)
    )
      return pixels() * 0.97 || null;
    // A dot operator in this HFT combination prints in the same square as
    // a syllable. Other middle dots and explicit substitutes have their own metrics.
    const dot =
      text === '∙' &&
      paragraph.tableCell &&
      source?.language === 'symbol' &&
      source.name === '한양신명조' &&
      shape.bold === false &&
      externalHft(content.format, source);
    if (
      shape.italic === false &&
      (dot || (source?.language === 'hangul' && /^[가-힣]$/.test(text)))
    ) {
      const hangul = dot ? sourceAt(shape.id, '가', 0) : source;
      if (
        hangul?.name === '휴먼명조' &&
        externalBatangPair(content.format, hangul, sourceAt(shape.id, 'A', 0))
      )
        return pixels() * 0.97 || null;
    }
    if (
      source?.name === 'HCI Poppy' &&
      /^[.,()]$/.test(text) &&
      usesBatang(shape.id, source) &&
      plainHft(content.format, source) &&
      !source.metadata.font?.binaryItemIDRef
    )
      return pixels() * 0.32 || null;
    if (usesKoPubDotum(content.format, source)) {
      const em = hcrDotumWidth(text);
      if (em !== null) return pixels() * em || null;
    }
    if (source?.name === '돋움체') {
      const em = dotumCheFallback(content.format, source, text);
      if (em !== null) return pixels() * em || null;
    }
    // Italic letters stand as far apart as the upright ones, and bold ones in most fonts.
    const bold = shape.bold === true ? boldRoom(source, text) : 0,
      advance = documentCharacterAdvance(text, source);
    if (source?.name === 'HCI Poppy' && /^[0-9]$/.test(text) && plainHft(content.format, source))
      return pixels() * 0.55 || null;
    const em = mediumBatangEm(content.format, source, shape, paragraph, text);
    if (em !== null) {
      const ratio = metrics.horizontalScale(
        shape.id,
        glyph?.text ?? paragraph.text,
        glyph?.unit ?? unit,
        Infinity,
      );
      if (ratio <= 1) {
        // Count 4-HWPUNIT steps. Only uncompressed glyphs round to the
        // nearest step. Return the unscaled width for Canvas.
        const steps = Math.floor((pixels() * 75) / 4 + 1e-8);
        const scaled = steps * em * ratio;
        const width = ratio === 1 && text !== ' ' ? Math.round(scaled) : Math.floor(scaled + 1e-8);
        if (width > 0) return (width * 4) / 75 / ratio;
      }
    }
    if (advance !== null) return pixels() * (advance + bold) || null;
    if (shape.italic !== false) return null;
    const code = text.charCodeAt(0);
    if (code < 0x20 || code > 0x7e) return null;
    if (!plainHft(content.format, source) || !Object.hasOwn(HFT_ASCII_METRICS, source.name))
      return null;
    if (source.name === '한양중고딕') {
      if (
        text === '-' &&
        paragraph.tableCell &&
        shape.bold === false &&
        externalHftDotum(content.format, source)
      )
        return pixels() * dotumNumericMarks[text] || null;
      const em = code >= 48 && code <= 57 ? 0.55 : dotumPunctuation[text];
      if (em !== undefined) return pixels() * em || null;
    }
    // 적용 대상이 아닌 글꼴에는 CSS 스타일을 다시 계산하지 않습니다.
    const table = HFT_ASCII_METRICS[source.name],
      size = pixels();
    if (!table || !(size > 0)) return null;
    return (table.widths[code - table.first] / table.em + bold) * size;
  };
}
