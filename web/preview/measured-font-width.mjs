import { boldRoom, documentCharacterAdvance } from './document-character-advance.mjs';
import { createCharacterFontSource } from './character-font-display.mjs';
import { HFT_ASCII_METRICS } from './hft-ascii-metrics.mjs';
import { automaticNumberSource } from './automatic-number-text.mjs';
import { createCharacterFontMetricDisplay } from './character-font-metric-display.mjs';
import { canvasFontSize } from './canvas-font-size.mjs';

// When the HFT file is unavailable, the Mac viewer uses HCRDotum or
// HCRBatang for Latin digits. Keep explicit substitutes and embedded faces.
function plainHft(format, source) {
  const metadata = source?.metadata;
  return format === 'hwpx'
    ? metadata?.format === 'hwpx' &&
        metadata.font?.type === 'HFT' &&
        metadata.font.face === source.name &&
        ['0', 'false'].includes(metadata.font.isEmbedded) &&
        metadata.substitute == null
    : Number.isInteger(metadata?.attributes) &&
        metadata.attributes >= 0 &&
        metadata.attributes <= 255 &&
        (metadata.attributes & 0x9f) === 2 &&
        metadata.substitute === null &&
        Array.isArray(metadata.typeInfo) &&
        metadata.typeInfo.length === 10;
}

const dotumPunctuation = { '(': 0.313, ')': 0.313, '*': 0.498, ',': 0.258, '.': 0.27, '/': 0.374 };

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

export function createMeasuredFontWidth(
  content,
  metrics = createCharacterFontMetricDisplay(content),
) {
  const sourceAt = createCharacterFontSource(content);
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
      content.format === 'hwpx' &&
      source?.name === '신명 중명조' &&
      plainHft(content.format, source) &&
      !source.metadata.font.binaryItemIDRef &&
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
