import { boldRoom, documentCharacterAdvance } from './document-character-advance.mjs';
import {
  createCharacterFontLookup,
  externalHft,
  externalHftDotum,
  plainHft,
} from './character-font-display.mjs';
import {
  batangBodyWidth,
  batangCellWidth,
  dotumNumericMarks,
  externalBatangPair,
  humanBatang,
} from './hft-cell-spacing.mjs';
import { HFT_ASCII_METRICS } from './hft-ascii-metrics.mjs';
import { automaticNumberSource } from './automatic-number-text.mjs';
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

// Mac Viewer prints this external Light face in HCRDotum, even in
// documents which nominate HCR Batang as the substitute.
function koPubWorldLight(format, source) {
  if (source?.name !== 'KoPubWorld바탕체 Light') return false;
  const metadata = source.metadata;
  if (!metadata || metadata.defaultName) return false;
  const { font, typeInfo: info, substitute } = metadata;
  if (format === 'hwpx') {
    const external = (face) =>
      face?.type === 'TTF' && ['0', 'false'].includes(face.isEmbedded) && !face.binaryItemIDRef;
    if (metadata.format !== format || font?.face !== source.name || !external(font)) return false;
    return substitute === null
      ? info?.familyType === 'FCAT_UNKNOWN' && info.weight === '3' && info.proportion === '0'
      : substitute?.face === 'HCR Batang' && external(substitute) && info == null;
  }
  if (format !== 'hwp5') return false;
  return substitute === null
    ? metadata.attributes === 0x41 &&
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

const dotumPunctuation = {
  '(': 0.313,
  ')': 0.313,
  '*': 0.498,
  ',': dotumNumericMarks[','],
  '.': dotumNumericMarks['.'],
  '/': 0.374,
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

// Widths in thousandths of an em. A space advances half an em in the
// printed line, including when the PDF font's own space is narrower.
const dotumUpper = [
  654, 664, 633, 701, 625, 609, 645, 694, 317, 515, 664, 584, 826, 728, 676, 660, 681, 683, 617,
  573, 702, 594, 897, 607, 581, 584,
];
const dotumLower = [
  563, 581, 513, 578, 567, 336, 563, 594, 271, 268, 559, 258, 919, 595, 582, 552, 552, 427, 513,
  349, 595, 469, 760, 483, 466, 479,
];
const hcrDotumMarks = {
  ...dotumPunctuation,
  ':': 0.312,
  ';': 0.312,
  '+': 0.548,
  '-': dotumNumericMarks['-'],
  '%': 0.853,
  '[': 0.338,
  ']': 0.329,
  '?': 0.57,
  _: 0.532,
  '·': 0.294,
  '~': 0.546,
};
function hcrDotumWidth(text) {
  if (/^[가-힣]$/.test(text)) return 0.97;
  if (/^[A-Z]$/.test(text)) return dotumUpper[text.charCodeAt(0) - 65] / 1000;
  if (/^[a-z]$/.test(text)) return dotumLower[text.charCodeAt(0) - 97] / 1000;
  if (/^[0-9]$/.test(text)) return 0.55;
  return hcrDotumMarks[text] ?? null;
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

// 바탕과 바탕체, 한컴돋움은 글꼴 이름과 외부 TTF의 분류·비율을 함께 확인한다.
export function externalGothicTtf(format, { name, metadata }, proportion, weight = 6) {
  if (metadata?.substitute !== null) return false;
  const { font, typeInfo: info, attributes, defaultName } = metadata;
  if (format === 'hwpx')
    return (
      metadata.format === format &&
      !defaultName &&
      font?.face === name &&
      font.type === 'TTF' &&
      ['0', 'false'].includes(font.isEmbedded) &&
      !font.binaryItemIDRef &&
      info?.familyType === 'FCAT_GOTHIC' &&
      info.weight === String(weight) &&
      info.proportion === String(proportion)
    );
  return (
    format === 'hwp5' &&
    Array.isArray(info) &&
    info.length === 10 &&
    info[0] === 2 &&
    info[2] === weight &&
    info[3] === proportion &&
    ((attributes === 0x41 && !defaultName) ||
      (attributes === 0x61 &&
        (((name === '바탕' || name === 'Batang') && defaultName === 'Batang') ||
          (name === '한컴바탕' && defaultName === 'Haansoft Batang')) &&
        proportion === 0 &&
        info[1] === 3))
  );
}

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

export const yoonGothicCell = (format, source) =>
  source?.name === '한컴 윤고딕 230' && externalGothicTtf(format, source, 3, 6);

export function createMeasuredFontWidth(
  content,
  metrics = createCharacterFontMetricDisplay(content),
) {
  const { sourceAt, usesBatang } = createCharacterFontLookup(content);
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
      } else if (/^[·:*]$/.test(text)) return pixels() * hcrDotumMarks[text] || null;
    }
    if (
      !paragraph.tableCell &&
      !paragraph.drawingText &&
      source?.name === '바탕' &&
      shape.italic === false &&
      externalGothicTtf(content.format, source, 0)
    ) {
      if (/^[가-힣]$/.test(text)) return pixels() * 0.97 || null;
      if (/^[.,()]$/.test(text)) return pixels() * 0.32 || null;
      if (/^[0-9]$/.test(text)) return pixels() * 0.55 || null;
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
      usesGulimCheFallback(content.format, source) ||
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
    // Viewer uses HCRDotum for these external faces.
    if (
      (source?.name === 'Batang' &&
        shape.italic === false &&
        externalGothicTtf(content.format, source, 0)) ||
      koPubWorldLight(content.format, source) ||
      gothicAscii(content.format, source, text)
    ) {
      const em = hcrDotumWidth(text);
      if (em !== null) return pixels() * em || null;
    }
    if (paragraph.tableCell) {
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
    if (
      source?.name === '신명 중명조' &&
      externalHft(content.format, source) &&
      /^[가-힣]$/.test(text) &&
      advance === 1 &&
      !bold
    ) {
      const ratio = metrics.horizontalScale(
        shape.id,
        glyph?.text ?? paragraph.text,
        glyph?.unit ?? unit,
      );
      if (ratio < 1) {
        // Compressed HFT syllables use whole 4-HWPUNIT steps both before
        // and after scaling. Canvas still applies the horizontal scale once.
        const steps = Math.floor((pixels() * 75) / 4 + 1e-8);
        const compressed = Math.floor(steps * ratio + 1e-8);
        if (compressed > 0) return (compressed * 4) / 75 / ratio;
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
