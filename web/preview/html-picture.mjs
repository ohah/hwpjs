/** Pictures that copied HTML carries in itself. Addresses are left alone: nothing is fetched. */
const DATA = /^\s*data:image\/(?:png|jpe?g);base64,([a-z0-9+/=\s]+)$/i;
const MAX_BYTES = 8 * 1024 * 1024;
/** The markers of a JPEG that open a frame, whose header holds the size. */
const FRAMES = new Set([192, 193, 194, 195, 197, 198, 199, 201, 202, 203, 205, 206, 207]);

/** The size in the header of a PNG or JPEG, or null. */
function pixelsOf(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const size = (width, height) => (width > 0 && height > 0 ? { width, height } : null);
  if (bytes.length > 32 && view.getUint32(0) === 0x89504e47)
    return size(view.getUint32(16), view.getUint32(20));
  if (bytes.length < 12 || view.getUint16(0) !== 0xffd8) return null;
  for (let at = 2; at + 9 <= bytes.length && bytes[at] === 0xff;) {
    if (FRAMES.has(bytes[at + 1])) return size(view.getUint16(at + 7), view.getUint16(at + 5));
    at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** `{ bytes, mime, pixels, width, height }` with the size on the page in HWPUNIT, or null. */
export function pictureOf(node, css, lengthOf) {
  const [, data] = DATA.exec(node.getAttribute('src') ?? '') ?? [];
  if (!data || data.length > (MAX_BYTES / 3) * 4 + 4) return null;
  let bytes;
  try {
    bytes = Uint8Array.from(atob(data.replace(/\s+/g, '')), (letter) => letter.charCodeAt(0));
  } catch {
    return null;
  }
  const pixels = pixelsOf(bytes);
  if (!pixels) return null;
  const given = (name) => {
    const length = lengthOf(css[name]) ?? lengthOf(node.getAttribute(name));
    return length > 0 ? length : null;
  };
  let width = given('width'),
    height = given('height');
  // One side alone keeps the shape of the picture.
  width ??= height ? (height * pixels.width) / pixels.height : pixels.width * 75;
  height ??= (width * pixels.height) / pixels.width;
  return { bytes, mime: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg', pixels, width, height };
}

/** The size on the page, not beyond the room there. */
export function fitPicture({ width, height }, { room, tall }) {
  const scale = Math.min(1, room / width, tall / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
