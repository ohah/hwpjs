const MARK = 'data-hwpjs-object';
/** A larger object stays in the page it was copied in. */
export const OBJECT_HTML_BYTES = 4 * 1024 * 1024;
const CHUNK = 0x6000; // A multiple of three, so that the parts of the text join.

const encoded = (bytes) => {
  let text = '';
  for (let at = 0; at < bytes.length; at += CHUNK)
    text += btoa(String.fromCharCode(...bytes.subarray(at, at + CHUNK)));
  return text;
};
function decoded(text) {
  if (!text || text.length > Math.ceil(OBJECT_HTML_BYTES / 3) * 4) return null;
  try {
    const bytes = Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
    return bytes.length && bytes.length <= OBJECT_HTML_BYTES ? bytes : null;
  } catch {
    return null;
  }
}

/**
 * HTML that names a copied object. With `alone`, a document that holds only this object goes along
 * for the other windows.
 */
export function markObject({ id, format, table = false, alone = null }, html = '') {
  const carried =
    alone && alone.bytes.length <= OBJECT_HTML_BYTES
      ? ` data-hwpjs-format="${format}" data-hwpjs-table="${table ? 1 : 0}"` +
        ` data-hwpjs-place="${alone.object.section},${alone.object.paragraph},${alone.object.unit}"` +
        ` data-hwpjs-document="${encoded(alone.bytes)}"`
      : '';
  return `<span ${MARK}="${id}"${carried}></span>${html}`;
}

export const namesObject = (html, id) => html.includes(`${MARK}="${id}"`);

/** The object that another window put into the clipboard. The engine checks its document again. */
export function carriedObject(html) {
  const tag = new RegExp(`<span\\b[^>]*\\b${MARK}="[^"]*"[^>]*>`, 'i').exec(html)?.[0];
  if (!tag) return null;
  const read = (name) => new RegExp(`\\bdata-hwpjs-${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? '';
  const format = read('format'),
    place = /^(\d{1,10}),(\d{1,10}),(\d{1,10})$/.exec(read('place'));
  const numbers = place?.slice(1).map(Number);
  if (!['hwp5', 'hwpx'].includes(format) || !numbers?.every((value) => value <= 0xffffffff))
    return null;
  const bytes = decoded(read('document'));
  const [section, paragraph, unit] = numbers;
  return (
    bytes && { format, table: read('table') === '1', object: { section, paragraph, unit }, bytes }
  );
}
