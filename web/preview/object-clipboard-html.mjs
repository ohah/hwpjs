const MARK = 'data-hwpjs-object';
/** A larger object stays in the page it was copied in. */
export const OBJECT_HTML_BYTES = 4 * 1024 * 1024;
const MAX_OBJECTS = 256;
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
export function markObject({ id, format, table = false, alone = null, shifts = null }, html = '') {
  const places = alone && [alone.object, ...(alone.others ?? [])];
  const carried =
    alone && alone.bytes.length <= OBJECT_HTML_BYTES
      ? ` data-hwpjs-format="${format}" data-hwpjs-table="${table ? 1 : 0}"` +
        ` data-hwpjs-place="${places.map((at) => [at.section, at.paragraph, at.unit]).join(';')}"` +
        (shifts ? ` data-hwpjs-shift="${shifts.map(({ x, y }) => [x, y]).join(';')}"` : '') +
        ` data-hwpjs-document="${encoded(alone.bytes)}"`
      : '';
  return `<span ${MARK}="${id}"${carried}></span>${html}`;
}

/** An image for the programs that take HTML first, in the size that it has on the page. */
export async function pictureHtml(blob, { width, height } = {}) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const side = (name, units) => (units > 0 ? ` ${name}="${Math.round(units / 75)}"` : '');
  return (
    `<img src="data:${blob.type};base64,${encoded(bytes)}"` +
    `${side('width', width)}${side('height', height)}>`
  );
}

export const showsPicture = (html) => /<img\b/i.test(html);

/** Whether HTML comes with an object of this editor, which then goes in instead of an image. */
export const holdsObject = (html) => html.includes(`${MARK}="`);

export const namesObject = (html, id) => html.includes(`${MARK}="${id}"`);

/** Lists of numbers with a semicolon between them. Null when one is not as it has to be. */
const numbersOf = (text, form) => {
  const parts = text.split(';');
  return parts.length <= MAX_OBJECTS && parts.every((part) => form.test(part))
    ? parts.map((part) => part.split(',').map(Number))
    : null;
};

/** The object that another window put into the clipboard. The engine checks its document again. */
export function carriedObject(html) {
  const tag = new RegExp(`<span\\b[^>]*\\b${MARK}="[^"]*"[^>]*>`, 'i').exec(html)?.[0];
  if (!tag) return null;
  const read = (name) => new RegExp(`\\bdata-hwpjs-${name}="([^"]*)"`, 'i').exec(tag)?.[1] ?? '';
  const format = read('format'),
    places = numbersOf(read('place'), /^\d{1,10}(?:,\d{1,10}){2}$/),
    shifts = numbersOf(read('shift'), /^-?\d{1,9},-?\d{1,9}$/);
  if (
    !['hwp5', 'hwpx'].includes(format) ||
    !places?.flat().every((value) => value <= 0xffffffff) ||
    (shifts && shifts.length !== places.length)
  )
    return null;
  const bytes = decoded(read('document'));
  const [object, ...others] = places.map(([section, paragraph, unit]) => ({
    section,
    paragraph,
    unit,
  }));
  return (
    bytes && {
      format,
      table: read('table') === '1',
      object,
      ...(others.length && { others }),
      ...(shifts && { shifts: shifts.map(([x, y]) => ({ x, y })) }),
      bytes,
    }
  );
}
