/** Display-only script choice; never rewrites document language references. */
import { FONT_LANGUAGES } from '../../js/font-faces.mjs';
import { createFontLanguageResolver } from './font-language-context.mjs';
export { displayFontLanguage } from './font-language-context.mjs';
export function quoteCssFontFamily(name) {
  // oxlint-disable-next-line no-control-regex -- CSS 글꼴 이름 안의 제어문자를 코드포인트 escape로 바꾸는 출력 보호다.
  return `"${name.replace(/["\\\x00-\x1f\x7f]/g, (character) => `\\${character.codePointAt(0).toString(16)} `)}"`;
}

export function createCharacterFontLookup(content) {
  const languageAt = createFontLanguageResolver();
  const names = new Map(
    (content.fontFaces ?? []).map((row) => [`${row.language}:${row.id}`, row.name]),
  );
  // Match the HWP exporter's Latin default for a Korean-only font table.
  // Keep this in the display lookup so the document retains its original font IDs.
  if (
    content.format === 'hwpx' &&
    content.fontFaces?.length === 1 &&
    names.get('hangul:0') === '함초롬바탕'
  )
    names.set('latin:0', '함초롬돋움');
  const references = new Map(
    (content.characterFontReferences ?? []).map((row) => [row.id, row.fontIds]),
  );
  const metadata = new Map(
    (content.fontFaceMetadata ?? []).map((row) => [`${row.language}:${row.id}`, row]),
  );
  const sourceAt = (id, text, unit) => {
    if (typeof text !== 'string' || !Number.isInteger(unit) || unit < 0 || unit >= text.length)
      return null;
    const language = languageAt(text, unit);
    const fontId = references.get(id)?.[language];
    if (fontId == null) return null;
    const name = names.get(`${FONT_LANGUAGES[language]}:${fontId}`);
    if (typeof name !== 'string' || name.length === 0) return null;
    const resource = metadata.get(`${FONT_LANGUAGES[language]}:${fontId}`);
    return { name, id: fontId, language: FONT_LANGUAGES[language], metadata: resource };
  };
  return {
    sourceAt,
    usesBatang(id, source) {
      if (source.language === 'hangul')
        return (
          myeongjo.has(source.name) ||
          ((source.name === 'Haansoft Batang' ||
            source.name === '한컴바탕' ||
            source.name === '바탕') &&
            externalGothicTtf(content.format, source, 0)) ||
          (source.name === '신명 중명조' && externalHft(content.format, source))
        );
      if (source.language !== 'latin' || source.name !== 'HCI Poppy') return false;
      return myeongjo.has(names.get(`hangul:${references.get(id)?.[0]}`));
    },
  };
}

// 외부 TTF는 글꼴 이름과 분류·비율을 함께 확인한다.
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
        info[1] === 11 &&
        ((name === '굴림체' && defaultName === 'GulimChe' && weight === 6 && proportion === 9) ||
          (name === '맑은 고딕' &&
            defaultName === 'Malgun Gothic' &&
            weight === 5 &&
            proportion === 3))) ||
      (attributes === 0x61 &&
        info[1] === 3 &&
        ((proportion === 0 &&
          (((name === '바탕' || name === 'Batang') && defaultName === 'Batang') ||
            ((name === '한컴바탕' || name === 'Haansoft Batang') &&
              defaultName === 'Haansoft Batang') ||
            (name === 'Haansoft Dotum' && defaultName === name))) ||
          (name === '함초롬돋움' &&
            defaultName === 'HCR Dotum' &&
            proportion === 4 &&
            weight === 5))))
  );
}

// When the HFT file is unavailable, the Mac viewer uses HCRDotum or
// HCRBatang for Latin digits. Keep explicit substitutes and embedded faces.
export function plainHft(format, source) {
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

export function externalHft(format, source) {
  return (
    plainHft(format, source) &&
    !source.metadata.font?.binaryItemIDRef &&
    !source.metadata.defaultName
  );
}

export function externalHftDotum(format, source) {
  if (source?.name !== '한양중고딕') return false;
  if (externalHft(format, source)) return true;
  // These HWP5 faces also record a Latin default name. The Mac viewer
  // still prints the digits in HCRDotum, as for the HFT without that name.
  const meta = source.metadata;
  return (
    format === 'hwp5' &&
    meta?.attributes === 0x62 &&
    (meta.defaultName === 'HY Junggothic' || meta.defaultName === 'HY JungGothic') &&
    plainHft(format, source) &&
    !meta.font?.binaryItemIDRef &&
    meta.typeInfo.every((value, index) => value === (index === 0 ? 2 : 0))
  );
}

export function createCharacterFontSource(content) {
  return createCharacterFontLookup(content).sourceAt;
}

// Missing HFT faces otherwise inherit the editor's sans-serif UI font.
// Preserve the document's first and substitute choices, including for digits
// whose Latin face is shared by both serif and sans-serif character styles.
const myeongjo = new Set(['휴먼명조', '한양신명조', 'HY신명조']);
const batang = ['함초롬바탕', 'HCR Batang', 'AppleMyungjo', 'Batang', 'Noto Serif CJK KR'];

const batangList = batang.map(quoteCssFontFamily).join(', ');

export function createCharacterFontDisplay(content) {
  const { sourceAt, usesBatang } = createCharacterFontLookup(content);
  return (id, text, unit) => {
    const source = sourceAt(id, text, unit);
    if (!source) return null;
    const { name, metadata: resource } = source,
      sub = resource?.substitute;
    const candidates = [name];
    // Only explicit TTF substitutes are CSS candidates. HFT/unknown kinds and
    // default names remain metadata; the browser still owns actual matching.
    const substitute =
      resource?.format === 'hwpx'
        ? sub?.type === 'TTF' && ['0', 'false'].includes(sub.isEmbedded)
          ? sub.face
          : null
        : sub?.kind === 1
          ? sub.name
          : null;
    if (typeof substitute === 'string' && substitute.length && substitute !== name)
      candidates.push(substitute);
    const declared = candidates.map(quoteCssFontFamily).join(', ');
    if (usesBatang(id, source)) {
      if (!batang.includes(substitute)) return declared + ', ' + batangList;
      return [...candidates, ...batang.filter((family) => family !== substitute)]
        .map(quoteCssFontFamily)
        .join(', ');
    }
    return declared;
  };
}
