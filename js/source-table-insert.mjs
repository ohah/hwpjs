const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** @typedef {{tableNode: number, paragraph: number}} SourceTablePlacement */
/**
 * The reply of a table that already belongs to the document source: its table
 * node and the native number of the first paragraph in its first cell.
 * @param {Uint8Array} bytes
 * @returns {Readonly<SourceTablePlacement>}
 */
export function decodeSourceTablePlacement(bytes) {
  const value = JSON.parse(decoder.decode(bytes));
  const uint = (/** @type {unknown} */ number) =>
    typeof number === 'number' && Number.isInteger(number) && number >= 0 && number <= 0xffffffff;
  if (
    !value ||
    Object.keys(value).join() !== 'table_node,paragraph' ||
    !uint(value.table_node) ||
    !uint(value.paragraph)
  )
    throw new Error('InvalidSourceTablePlacement');
  return Object.freeze({ tableNode: value.table_node, paragraph: value.paragraph });
}
