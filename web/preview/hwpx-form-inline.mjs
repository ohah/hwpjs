// Display-only form text geometry, using the existing Native layout/font contract.
import { inlineCheckBoxIndex } from './checkbox-inline-layout.mjs';
export function inlineHwpxFormTextIndex(
  content,
  { autoSizeFrames, requestAutoSize, measurementSnapshot = content } = {},
) {
  const geometry = inlineCheckBoxIndex(
      { ...content, checkBoxes: [...(content.formTexts ?? []), ...(content.formButtons ?? [])] },
      {
        allowFormTextWrap: true,
        allowImplicitFormBackStyle: true,
        autoSizeFrames,
        requestAutoSize,
        measurementSnapshot,
      },
    ),
    result = new Map();
  result.unavailable = geometry.unavailable;
  for (const [key, box] of geometry) {
    if (!box) {
      result.set(key, null);
      continue;
    }
    const row = box.checkBox;
    const button = row.kind === 'button';
    const multiline = row.kind === 'edit_box' && row.sourceAttrs?.booleans?.multiLine === true;
    if (
      typeof row.drawFrame !== 'boolean' ||
      (button && !fixedHwpxPushButton(row)) ||
      (!multiline && /[\r\n]/.test(row.caption)) ||
      (multiline &&
        (/\t/.test(row.caption) || !Number.isFinite(box.fontHeight) || box.fontHeight <= 0))
    ) {
      result.unavailable.push({
        section: row.section,
        formNode: row.formNode,
        reason: 'UnsupportedFormTextPreviewMode',
      });
      continue;
    }
    result.set(key, {
      width: box.width,
      height: box.height,
      ...(box.frameBasis
        ? {
            storedFrame: box.storedFrame,
            frameBasis: box.frameBasis,
            autoSizeContext: box.autoSizeContext,
            autoSizeOwner: box.autoSizeOwner,
          }
        : {}),
      affectLineSpacing: box.affectLineSpacing,
      font: box.font,
      label: row.caption,
      textOffset: box.textOffset,
      foreground: row.foreColor,
      background: row.backColor,
      drawFrame: row.drawFrame,
      checkBox: null,
      multiline,
      wordWrap: multiline && row.sourceLayout.character.word_wrap === true,
      lineHeight: multiline ? (box.lineHeight ?? box.fontHeight) : null,
      form: button
        ? { ...row, source: { ...row.sourceAttrs, kind: 'push_button' } }
        : { ...row, source: row.sourceAttrs },
      ...(button ? { pushButtonOwner: row, readOnly: true } : {}),
    });
  }
  return result;
}

function fixedHwpxPushButton(row) {
  const attributes = row.sourceAttrs;
  return (
    !row.error &&
    !row.layoutError &&
    row.sourceLayout?.formNode === row.formNode &&
    row.sourceLayout.kind === 'button' &&
    row.sourceLayout.character?.auto_size === false &&
    row.sourceLayout.character.word_wrap === false &&
    attributes?.kind === 'button' &&
    attributes.booleans?.enabled === true &&
    attributes.booleans.drawFrame === true &&
    attributes.integers?.borderTypeIDRef === 4 &&
    attributes.strings?.command === '' &&
    (attributes.strings.value === 'UNCHECKED' || attributes.strings.value === null) &&
    attributes.strings.caption === row.caption &&
    row.caption.trim() &&
    !/[\r\n\t]/u.test(row.caption)
  );
}
