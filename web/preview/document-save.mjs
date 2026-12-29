import { convertHwp5ToHwpx, convertHwpxToHwp5 } from '../../js/hwpx-convert.mjs';

// Native snapshot only: display text and textarea drafts are never serialized.
export function saveDocument(editor, format, allowStaleLayout = false) {
  if (!editor) throw new Error('EditorNotOpen');
  if (typeof allowStaleLayout !== 'boolean') throw new TypeError('InvalidStaleLayoutPolicy');
  if (format === 'hwpx') return { bytes: editor.save(), format, layoutRequiresReflow: true };
  if (format === 'hwp5') return { ...editor.save({ allowStaleLayout }), format };
  throw new Error('UnknownDocumentFormat');
}

/**
 * The open document in the format of `target`. A copy in the other format comes with `losses`, what
 * of the document has no place there. The document that is open stays as it is.
 */
export async function saveDocumentAs(
  module,
  editor,
  format,
  target,
  allowStaleLayout = false,
  hwpxColors = undefined,
) {
  if (
    hwpxColors !== undefined &&
    (hwpxColors !== 'xml-rgb' || format !== 'hwpx' || target !== 'hwp5')
  )
    throw Error('InvalidHwpxColors');
  if (target === undefined || target === format)
    return saveDocument(editor, format, allowStaleLayout);
  if (target !== 'hwpx' && target !== 'hwp5') throw new Error('UnsupportedSaveFormat');
  const convert = target === 'hwpx' ? convertHwp5ToHwpx : convertHwpxToHwp5;
  const source = saveDocument(editor, format, true);
  const { bytes, losses } = await convert(module, source.bytes, hwpxColors);
  return {
    bytes,
    format: target,
    layoutRequiresReflow: true,
    losses,
    ...(hwpxColors && { hwpxColors }),
  };
}
