import { externalHft, externalHftDotum, plainHft } from './character-font-display.mjs';
import { characterSpacingDelta } from './character-spacing-arithmetic.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

// HCRDotum widths in the Mac viewer's print output.
export const dotumNumericMarks = Object.freeze({ '-': 0.466, ',': 0.258, '.': 0.27 });

export const dotumPunctuation = {
  '(': 0.313,
  ')': 0.313,
  '*': 0.498,
  ',': dotumNumericMarks[','],
  '.': dotumNumericMarks['.'],
  '/': 0.374,
};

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
export function hcrDotumWidth(text) {
  if (/^[가-힣]$/.test(text)) return 0.97;
  if (/^[A-Z]$/.test(text)) return dotumUpper[text.charCodeAt(0) - 65] / 1000;
  if (/^[a-z]$/.test(text)) return dotumLower[text.charCodeAt(0) - 97] / 1000;
  if (/^[0-9]$/.test(text)) return 0.55;
  return hcrDotumMarks[text] ?? null;
}

// In a compressed Hangul list the Viewer places the small dot in an
// uncompressed slot. The letters use four-unit advances and the full
// last letter must fit before negative character spacing is applied.
export function dotListSpacing(format, sourceAt, metrics, shape, { text, unit }) {
  const ch = text[unit];
  if (!/^[가-힣A-Za-z ]$/.test(ch) || shape.bold !== false || shape.italic !== false) return null;
  const percent = metrics.spacingPercent(shape.id, text, unit);
  const ratio = metrics.horizontalScale(shape.id, text, unit);
  if (
    !(percent < 0 && percent >= -50 && ratio > 0 && ratio < 1) ||
    !externalHftDotum(format, sourceAt(shape.id, text, unit))
  )
    return null;
  const height = metrics.relativeHeight(shape.id, text, unit, shape.height);
  const em = ch === ' ' ? 0.5 : /^[가-힣]$/.test(ch) ? 1 : hcrDotumWidth(ch);
  const steps = Math.floor((height * ratio * em) / 4 + 1e-8);
  const delta = characterSpacingDelta(steps, percent);
  if (steps < 1 || delta === null) return null;
  return { width: hwpUnitPixels(steps * 4), advance: hwpUnitPixels((steps + delta) * 4) };
}

// Viewer prints these external TTF runs in HCR Batang (14.55 pt at 15 pt).
// The HFT with the same name has different wrap points.
export function humanBatang(format, { metadata }, text) {
  return /^[가-힣.,()]$/.test(text) && externalHumanTtf(format, metadata);
}

function externalHumanTtf(format, metadata) {
  if (!metadata || metadata.substitute != null) return false;
  const info = metadata.typeInfo;
  if (format === 'hwpx') {
    const font = metadata.font;
    return (
      metadata.format === 'hwpx' &&
      font?.type === 'TTF' &&
      font.face === '휴먼명조' &&
      ['0', 'false'].includes(font.isEmbedded) &&
      !font.binaryItemIDRef &&
      info?.familyType === 'FCAT_GOTHIC' &&
      info.proportion === '4'
    );
  }
  // HWP5 can repeat the face as its default (bit 0x20). This adds
  // no substitute, and HWPX omits that repeated name.
  return (
    ((metadata.attributes === 0x41 && !metadata.defaultName) ||
      (metadata.attributes === 0x61 && metadata.defaultName === '휴먼명조')) &&
    Array.isArray(info) &&
    info.length === 10 &&
    info[0] === 2 &&
    info[3] === 4
  );
}

function humanDotumFace(format, source, weight) {
  if (source?.name !== '휴먼명조' || !externalHumanTtf(format, source.metadata)) return false;
  const info = source.metadata.typeInfo;
  return format === 'hwpx' ? info.weight === String(weight) : info[2] === weight;
}

// In the 10 pt body with -1% tracking both scripts print in HCRDotum.
// A comma following Hangul still uses the same punctuation width as in Latin.
export function bodyHumanDotumEm(format, sourceAt, metrics, shape, source, text, unit, ch) {
  if (
    source?.name !== '휴먼명조' ||
    shape.height !== 1000 ||
    shape.bold !== false ||
    shape.italic !== false ||
    metrics.spacingPercent(shape.id, text, unit) !== -1 ||
    !humanDotumFace(
      format,
      source.language === 'hangul' ? source : sourceAt(shape.id, '가', 0),
      5,
    ) ||
    !humanDotumFace(format, source.language === 'latin' ? source : sourceAt(shape.id, 'A', 0), 5)
  )
    return null;
  if (
    source.language === 'other' &&
    (ch === '「' || ch === '」') &&
    humanDotumFace(format, source, 6)
  )
    return 0.5;
  return source.language === 'hangul' || source.language === 'latin' ? hcrDotumWidth(ch) : null;
}

// The bold TTF and HFT pair uses HCRBatang-Bold in the Mac Viewer.
// Limit rounding to measured letters, common punctuation and regular spaces.
function boldBatangWidth(format, sourceAt, shape, ch) {
  if (!/^[가-힣0-9.,() ]$/.test(ch)) return null;
  const hangul = sourceAt(shape.id, '가', 0);
  const latin = sourceAt(shape.id, 'A', 0);
  if (
    hangul?.name !== '휴먼명조' ||
    !humanBatang(format, hangul, '가') ||
    hangul.metadata.defaultName ||
    latin?.name !== 'HCI Poppy' ||
    !externalHft(format, latin)
  )
    return null;
  if (/^[가-힣]$/.test(ch)) return 0.97;
  if (/^[0-9]$/.test(ch)) return 0.55;
  return ch === ' ' ? 0.5 : 0.32;
}

// Mac Viewer measures regular HFT digits and syllables in four-unit steps.
// A negative gap moves the next letter, but cannot make the previous one narrower.
export function hftCellSpacing(format, sourceAt, metrics, shape, { text, unit }, width) {
  const percent = metrics.spacingPercent(shape.id, text, unit);
  const ch = text[unit];
  if (
    !Number.isInteger(percent) ||
    percent < -50 ||
    percent > 0 ||
    !Number.isInteger(shape.height) ||
    shape.height <= 0 ||
    (shape.bold !== true && shape.bold !== false) ||
    shape.italic !== false
  )
    return null;
  // The fixed-width space is a control. Its quarter em belongs to the
  // run even when the document assigns a different font to OTHER.
  const source = ch === '\u2007' ? sourceAt(shape.id, '가', 0) : sourceAt(shape.id, text, unit);
  const fallback =
    humanMyeongjoWidth(format, sourceAt, source, shape, ch) ??
    (shape.bold
      ? boldBatangWidth(format, sourceAt, shape, ch)
      : batangCellWidth(format, sourceAt, source, shape, ch));
  if (shape.bold && fallback === null) return null;
  if (fallback === null && !externalHftDotum(format, source)) return null;
  const em =
    fallback ??
    (/[가-힣]/u.test(ch)
      ? 1
      : /[0-9]/.test(ch)
        ? 0.55
        : ch === ' '
          ? 0.5
          : ch === '\u2007'
            ? 0.25
            : (dotumNumericMarks[ch] ?? 0));
  // A compressed number still has to fit the last digit before its
  // negative spacing is applied. Canvas already includes the ratio.
  const scale =
    fallback !== null && percent < 0 && /^[0-9,]$/.test(ch) && sinmyeongjo(format, source)
      ? metrics.horizontalScale(shape.id, text, unit)
      : 1;
  const units = shape.height * em * scale;
  // Do not infer a document width from a Canvas fallback or a stretched glyph.
  if (units < 4 || Math.abs(width - hwpUnitPixels(units)) > 1e-6) return null;
  const steps =
    fallback !== null || dotumNumericMarks[ch] ? Math.round(units / 4) : Math.floor(units / 4);
  const delta = characterSpacingDelta(steps, percent);
  if (delta === null) return null;
  return {
    width: hwpUnitPixels(steps * 4),
    advance: hwpUnitPixels((steps + delta) * 4),
  };
}

// HWP5 may name both external faces in English. HWPX omits the names.
// This pair still prints in HCRBatang when both faces have the plain serif profile.
export function externalBatangPair(format, hangul, latin) {
  if (hangul?.name !== '휴먼명조' || latin?.name !== 'HCI Poppy') return false;
  if (externalHft(format, hangul) && externalHft(format, latin)) return true;
  if (format !== 'hwp5') return false;
  const named = (source, name) => {
    const meta = source.metadata;
    return (
      meta?.attributes === 0x62 &&
      meta.defaultName === name &&
      plainHft(format, source) &&
      !meta.font?.binaryItemIDRef &&
      meta.typeInfo.every((value, index) => value === (index === 0 ? 1 : 0))
    );
  };
  return named(hangul, 'Human Myeongjo') && named(latin, 'HCI Poppy');
}

// Mac Viewer print widths for the external HFT pair in thousandths of an em.
const upper = [
  706, 605, 685, 719, 627, 617, 683, 734, 305, 315, 660, 605, 839, 734, 732, 603, 705, 660, 627,
  664, 731, 706, 910, 705, 705, 626,
];
const lower = [
  569, 597, 552, 597, 536, 356, 562, 635, 287, 288, 582, 287, 907, 635, 588, 597, 579, 478, 496,
  356, 635, 563, 720, 542, 543, 486,
];

// Mac Viewer uses the HCR Batang widths below when the Latin face is
// external Poppy and the Hangul face is the TrueType Human Myeongjo.
// In body text the Mac Viewer prints this external TTF with a same-name HFT
// substitute in HCRBatang for both weights. Other substitutes keep their own metrics.
function humanHftSubstitute(format, source) {
  if (source?.name !== '휴먼명조' || source.language !== 'hangul') return false;
  const meta = source.metadata;
  const sub = meta?.substitute;
  if (!sub || meta.defaultName) return false;
  const info = meta.typeInfo;
  if (format === 'hwpx') {
    const font = meta.font;
    return (
      meta.format === format &&
      font?.face === source.name &&
      font.type === 'TTF' &&
      ['0', 'false'].includes(font.isEmbedded) &&
      !font.binaryItemIDRef &&
      sub.face === source.name &&
      sub.type === 'HFT' &&
      ['0', 'false'].includes(sub.isEmbedded) &&
      !sub.binaryItemIDRef &&
      info?.familyType === 'FCAT_GOTHIC' &&
      info.proportion === '4'
    );
  }
  return (
    format === 'hwp5' &&
    meta.attributes === 0xc1 &&
    sub.name === source.name &&
    sub.kind === 2 &&
    Array.isArray(info) &&
    info.length === 10 &&
    info[0] === 2 &&
    info[3] === 4
  );
}

// Mac Viewer prints this HFT in HCRBatang. Its ASCII advances match
// the Latin widths above. A space advances half an em in the document.
export function bodyMyeongjo(format, source, shape) {
  return (
    source?.name === '명조' &&
    shape?.height === 900 &&
    shape.bold === false &&
    shape.italic === false &&
    externalHft(format, source) &&
    myeongjoFamily(format, source)
  );
}

export function hcrBatangWidth(ch) {
  if (/^[가-힣]$/.test(ch)) return 0.97;
  const code = ch.charCodeAt(0);
  if (ch.length !== 1 || code < 32 || code > 126) return null;
  const letter = upper[code - 65] ?? lower[code - 97];
  if (letter) return letter / 1000;
  if (ch === ' ') return 0.5;
  if ('!"\'(),.:;[]`{|}'.includes(ch)) return 0.32;
  if (ch === '#' || ch === '$') return 0.61;
  if (ch === '%' || ch === '@') return 0.83;
  return ch === '&' ? 0.724 : 0.55;
}

// A slash between two Hangul letters inherits their language.
export function batangBodyWidth(format, sourceAt, source, shape, ch) {
  if (bodyMyeongjo(format, source, shape) || bodySinmyeongjo(format, sourceAt, source, shape))
    return hcrBatangWidth(ch);
  if (
    shape.italic === false &&
    typeof shape.bold === 'boolean' &&
    /^[가-힣]$/.test(ch) &&
    humanHftSubstitute(format, source)
  ) {
    const latin = sourceAt(shape.id, 'A', 0);
    return latin?.name === 'HCI Poppy' && externalHft(format, latin) ? 0.97 : null;
  }
  if (
    shape.italic !== false ||
    !source ||
    (ch !== '/' && (shape.bold !== false || !/^[A-Za-z:~%-]$/.test(ch))) ||
    (source.language !== 'latin' && !(ch === '/' && source.language === 'hangul'))
  )
    return null;
  const latin = source.language === 'latin' ? source : sourceAt(shape.id, 'A', 0);
  if (latin?.name !== 'HCI Poppy' || !externalHft(format, latin)) return null;
  const hangul = source.language === 'hangul' ? source : sourceAt(shape.id, '가', 0);
  if (hangul?.name !== '휴먼명조' || !humanBatang(format, hangul, '가')) return null;
  if (ch === ':') return 0.32;
  if (ch === '/' || ch === '~' || ch === '-') return 0.55;
  if (ch === '%') return 0.83;
  const code = ch.charCodeAt(0);
  return (upper[code - 65] ?? lower[code - 97]) / 1000;
}

// The Mac Viewer prints both scripts in HCRBatang for this HFT profile.
// HWPX omits the English default face name preserved by some HWP5 files.
function sinmyeongjo(format, source) {
  if (source?.name !== '한양신명조' || !plainHft(format, source)) return false;
  return myeongjoFamily(format, source);
}

export function bodySinmyeongjo(format, sourceAt, source, shape) {
  return (
    shape.bold === false &&
    shape.italic === false &&
    sinmyeongjo(format, source) &&
    sinmyeongjo(format, sourceAt(shape.id, '가', 0)) &&
    sinmyeongjo(format, sourceAt(shape.id, 'A', 0))
  );
}

function myeongjoFamily(format, source, englishName = 'HY Sinmyeongjo') {
  const { font, typeInfo, attributes, defaultName } = source.metadata;
  if (font?.binaryItemIDRef) return false;
  if (format === 'hwpx')
    return (
      typeInfo?.familyType === 'FCAT_MYUNGJO' &&
      typeInfo.weight === '0' &&
      typeInfo.proportion === '0' &&
      typeInfo.contrast === '0' &&
      typeInfo.strokeVariation === '0' &&
      typeInfo.armStyle === '0' &&
      typeInfo.letterform === '0' &&
      typeInfo.midline === '0' &&
      typeInfo.xHeight === '0'
    );
  return (
    format === 'hwp5' &&
    ((attributes === 0x42 && !defaultName) ||
      (attributes === 0x62 && defaultName === englishName)) &&
    typeInfo.every((value, index) => value === (index === 0 ? 1 : 0))
  );
}

// The faces share a name. In the Viewer PDF the HFT syllables use HCRBatang
// and the TTF ASCII and one dot leader use HCRDotum.
export function humanMyeongjoWidth(format, sourceAt, source, shape, ch) {
  const leader = ch === '․' && source?.language === 'other' && shape.bold === false;
  if (
    source?.name !== '휴먼명조' ||
    shape.italic !== false ||
    typeof shape.bold !== 'boolean' ||
    (source.language !== 'hangul' && source.language !== 'latin' && !leader)
  )
    return null;
  const hangul = source.language === 'hangul' ? source : sourceAt(shape.id, '가', 0);
  const latin = source.language === 'latin' ? source : sourceAt(shape.id, 'A', 0);
  if (
    hangul?.name !== '휴먼명조' ||
    latin?.name !== '휴먼명조' ||
    !plainHft(format, hangul) ||
    !myeongjoFamily(format, hangul, 'Human Myeongjo') ||
    !latinHumanSubstitute(format, latin) ||
    (leader && !latinHumanSubstitute(format, source))
  )
    return null;
  return leader ? 0.288 : hcrDotumWidth(ch);
}

function latinHumanSubstitute(format, { name, metadata }) {
  const sub = metadata?.substitute;
  if (!sub || metadata.defaultName) return false;
  const info = metadata.typeInfo;
  if (format === 'hwpx') {
    const font = metadata.font;
    return (
      metadata.format === format &&
      font?.face === name &&
      sub.face === '한컴바탕' &&
      [font, sub].every(
        (face) =>
          face.type === 'TTF' && ['0', 'false'].includes(face.isEmbedded) && !face.binaryItemIDRef,
      ) &&
      info?.familyType === 'FCAT_GOTHIC' &&
      info.weight === '5' &&
      info.proportion === '4'
    );
  }
  return (
    format === 'hwp5' &&
    metadata.attributes === 0xc1 &&
    sub.kind === 1 &&
    sub.name === '한컴바탕' &&
    Array.isArray(info) &&
    info.length === 10 &&
    info[0] === 2 &&
    info[2] === 5 &&
    info[3] === 4
  );
}

// Neutral punctuation may inherit Hangul, even in the middle of a Latin run.
// Check both font references before using the fallback's printed widths.
export function batangCellWidth(format, sourceAt, source, shape, ch) {
  if (shape.bold !== false || shape.italic !== false || !source) return null;
  const { language } = source;
  // A ratio and a unit in the same cell use the body face for both marks.
  if (
    (ch === ':' || ch === '/') &&
    (language === 'latin' || language === 'hangul') &&
    bodySinmyeongjo(format, sourceAt, source, shape)
  )
    return hcrBatangWidth(ch);
  // The regular HFT fallback uses half an em for a corner bracket
  // and half a Hangul advance for its halfwidth form.
  if (
    language === 'other' &&
    /^[「」｢｣]$/.test(ch) &&
    bodySinmyeongjo(format, sourceAt, source, shape)
  )
    return ch === '「' || ch === '」' ? 0.5 : 0.485;
  let em;
  if (
    language === 'symbol' &&
    ch === '◦' &&
    source.name === '한양신명조' &&
    externalHft(format, source)
  )
    em = 970;
  else if (language === 'hangul' && /^[가-힣]$/.test(ch)) em = 970;
  else if ((language === 'hangul' || language === 'latin') && /^[.,()]$/.test(ch)) em = 320;
  else if (language === 'latin') {
    const code = ch.charCodeAt(0);
    em = upper[code - 65] ?? lower[code - 97] ?? (/^[0-9-]$/.test(ch) ? 550 : 0);
  }
  if (!em) return null;
  const hangul = language === 'hangul' ? source : sourceAt(shape.id, '가', 0);
  if (hangul?.name !== '휴먼명조' && hangul?.name !== '한양신명조') return null;
  const latin = language === 'latin' ? source : sourceAt(shape.id, 'A', 0);
  if (language !== 'symbol' && sinmyeongjo(format, hangul) && sinmyeongjo(format, latin))
    return em / 1000;
  return externalBatangPair(format, hangul, latin) ? em / 1000 : null;
}
