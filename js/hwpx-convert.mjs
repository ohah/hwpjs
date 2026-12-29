import { createMemory } from './wasm-memory.mjs';

/** Conversion warnings and omissions in encounter order. */
export const CONVERSION_LOSSES = Object.freeze([
  'linked_picture',
  'missing_binary',
  'video',
  'unknown_object',
  'unknown_control',
  'unknown_field',
  'unknown_form',
  'damaged_object',
  'damaged_control',
  'picture_effect',
  'word_layout',
  'tracked_change',
  'history',
  'script',
  'xml_template',
  'gradient_position',
  'formatting',
  'chart',
]);
const known = new Set(CONVERSION_LOSSES);
const place = (value) => value === undefined || (Number.isSafeInteger(value) && value >= 0);

function lossesOf(text, entry) {
  const rows = JSON.parse(text);
  if (!Array.isArray(rows)) throw Error('InvalidConversionLosses');
  return Object.freeze(
    rows.map(
      ({
        kind,
        count,
        section,
        paragraph,
        preservedEmptyPicture,
        preservedEmptyEquation,
        preservedPictureLink,
        preservedUnclosedClick,
        unclosedClickStarts,
        blockedLinkCount,
        discardedLineStarts,
        embeddedFontLinks,
        storedFontLinks,
        fieldMetadataCount,
      }) => {
        if (
          (blockedLinkCount !== undefined || unclosedClickStarts !== undefined) &&
          (kind !== 'unknown_field' ||
            (blockedLinkCount !== undefined &&
              (entry !== 'hwp5_convert' || !place(blockedLinkCount) || blockedLinkCount < 1)) ||
            (unclosedClickStarts !== undefined &&
              (!place(unclosedClickStarts) || unclosedClickStarts < 1)) ||
            (unclosedClickStarts ?? 0) + 2 * (blockedLinkCount ?? 0) !== count)
        )
          throw Error('InvalidConversionLosses');
        if (
          embeddedFontLinks !== undefined ||
          storedFontLinks !== undefined ||
          fieldMetadataCount !== undefined
        ) {
          if (
            entry !== 'hwp5_convert' ||
            kind !== 'formatting' ||
            discardedLineStarts !== undefined ||
            (embeddedFontLinks === undefined) !== (storedFontLinks === undefined) ||
            !place(embeddedFontLinks) ||
            !place(storedFontLinks) ||
            !place(fieldMetadataCount) ||
            (embeddedFontLinks !== undefined &&
              (embeddedFontLinks < 1 || storedFontLinks > embeddedFontLinks)) ||
            (fieldMetadataCount !== undefined && fieldMetadataCount < 1) ||
            (embeddedFontLinks ?? 0) + (fieldMetadataCount ?? 0) > count
          )
            throw Error('InvalidConversionLosses');
        }
        if (
          discardedLineStarts !== undefined &&
          (entry !== 'hwp5_convert' ||
            kind !== 'formatting' ||
            count !== 1 ||
            !place(discardedLineStarts) ||
            discardedLineStarts < 1)
        )
          throw Error('InvalidConversionLosses');
        if (
          preservedUnclosedClick !== undefined &&
          (rows.length !== 1 ||
            preservedUnclosedClick !== true ||
            unclosedClickStarts !== 1 ||
            section !== 0 ||
            paragraph === undefined ||
            count !== 1)
        )
          throw Error('InvalidConversionLosses');
        if (
          (preservedEmptyPicture !== undefined || preservedEmptyEquation !== undefined) &&
          (entry !== 'hwp5_convert' ||
            kind !== 'missing_binary' ||
            rows.length !== 1 ||
            (preservedEmptyPicture !== undefined && preservedEmptyEquation !== undefined) ||
            (preservedEmptyPicture ?? preservedEmptyEquation) !== true)
        )
          throw Error('InvalidConversionLosses');
        if (
          preservedPictureLink !== undefined &&
          (entry !== 'hwp5_convert' ||
            kind !== 'linked_picture' ||
            rows.length !== 1 ||
            preservedPictureLink !== true)
        )
          throw Error('InvalidConversionLosses');
        if (!known.has(kind) || !Number.isSafeInteger(count) || count < 1)
          throw Error('InvalidConversionLosses');
        if (!place(section) || !place(paragraph)) throw Error('InvalidConversionLosses');
        return Object.freeze({
          kind,
          count,
          ...(section !== undefined && { section }),
          ...(paragraph !== undefined && { paragraph }),
          ...(preservedEmptyPicture && { preservedEmptyPicture }),
          ...(preservedEmptyEquation && { preservedEmptyEquation }),
          ...(preservedPictureLink && { preservedPictureLink }),
          ...(preservedUnclosedClick && { preservedUnclosedClick }),
          ...(unclosedClickStarts && { unclosedClickStarts }),
          ...(blockedLinkCount && { blockedLinkCount }),
          ...(discardedLineStarts && { discardedLineStarts }),
          ...(embeddedFontLinks && { embeddedFontLinks, storedFontLinks }),
          ...(fieldMetadataCount && { fieldMetadataCount }),
        });
      },
    ),
  );
}

/** Whether the engine has the conversion. One of before it does not. */
export function supportsHwpxConversion(module) {
  const names = new Set(WebAssembly.Module.exports(module).map(({ name }) => name));
  return ['hwpx_convert', 'hwpx_convert_ptr', 'hwpx_convert_losses_ptr'].every((name) =>
    names.has(name),
  );
}

/**
 * The bytes of an HWP file as an HWPX file, and what could not go along. A conversion gets a fresh
 * instance, so it cannot touch a document that is being edited.
 */
export function convertHwp5ToHwpx(source, bytes) {
  return convert(source, bytes, 'hwpx_convert');
}

/** @param {'xml-rgb'} [hwpxColors] Keep XML RGB values for older Hangul files. */
export function convertHwpxToHwp5(source, bytes, hwpxColors) {
  if (hwpxColors !== undefined && hwpxColors !== 'xml-rgb') throw Error('InvalidHwpxColors');
  return convert(source, bytes, 'hwp5_convert', hwpxColors);
}

async function convert(source, bytes, entry, hwpxColors) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('ExpectedUint8Array');
  const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(source);
  if (entry === 'hwpx_convert' && !supportsHwpxConversion(module))
    throw Error('HwpxConversionUnsupported');
  if (
    entry === 'hwp5_convert' &&
    !WebAssembly.Module.exports(module).some(({ name }) => name === entry)
  )
    throw Error('Hwp5ConversionUnsupported');
  const { exports: wasm } = await WebAssembly.instantiate(module, {});
  const run = hwpxColors === 'xml-rgb' ? wasm.hwp5_convert_xml_rgb : wasm[entry];
  if (typeof run !== 'function') throw Error('HwpxXmlColorsUnsupported');
  const memory = createMemory(wasm);
  try {
    if (memory.withBytes(bytes, (ptr, length) => run(ptr, length)) !== 1) throw memory.error();
    const converted = memory.copy(wasm.hwpx_convert_ptr(), wasm.hwpx_convert_len());
    if (!converted.length) throw Error('InvalidConversionOutput');
    const text = memory.copy(wasm.hwpx_convert_losses_ptr(), wasm.hwpx_convert_losses_len());
    return { bytes: converted, losses: lossesOf(new TextDecoder().decode(text), entry) };
  } finally {
    wasm.hwpx_convert_free();
  }
}
