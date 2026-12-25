// Reads the first page of a baseline TIFF: gray, palette or RGB, 8 bits a sample, not compressed.
const PIXEL_LIMIT = 64_000_000;
const SIZES = { 1: 1, 3: 2, 4: 4 };

export function isTiff(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 8) return false;
  const [a, b, c, d] = bytes;
  return (
    (a === 0x49 && b === 0x49 && c === 42 && d === 0) ||
    (a === 0x4d && b === 0x4d && c === 0 && d === 42)
  );
}

export function decodeTiff(bytes) {
  if (!isTiff(bytes)) throw new Error('InvalidTiff');
  const little = bytes[0] === 0x49;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const read = (at, size) =>
    size === 1
      ? view.getUint8(at)
      : size === 2
        ? view.getUint16(at, little)
        : view.getUint32(at, little);
  const directory = read(4, 4);
  const tags = new Map();
  for (let index = 0; index < read(directory, 2); index++) {
    const at = directory + 2 + index * 12;
    const size = SIZES[read(at + 2, 2)];
    const count = read(at + 4, 4);
    if (!size || count * size > bytes.length) continue;
    const from = count * size > 4 ? read(at + 8, 4) : at + 8;
    tags.set(
      read(at, 2),
      Array.from({ length: count }, (_, i) => read(from + i * size, size)),
    );
  }
  const one = (tag, fallback) => tags.get(tag)?.[0] ?? fallback;
  const [width, height, kind] = [one(256, 0), one(257, 0), one(262, -1)];
  const samples = one(277, 1);
  if (!width || !height || width * height > PIXEL_LIMIT) throw new Error('InvalidTiffSize');
  const depth = tags.get(258) ?? [1];
  if (
    one(259, 1) !== 1 ||
    one(284, 1) !== 1 ||
    tags.has(322) ||
    depth.some((bits) => bits !== 8) ||
    kind < 0 ||
    kind > 3 ||
    samples < (kind === 2 ? 3 : 1)
  )
    throw new Error('UnsupportedTiff');
  const palette = tags.get(320);
  if (kind === 3 && palette?.length !== 768) throw new Error('InvalidTiffPalette');
  const rgba = new Uint8ClampedArray(width * height * 4);
  const rows = Math.min(one(278, height), height);
  for (const [strip, start] of (tags.get(273) ?? []).entries()) {
    const first = strip * rows;
    const pixels = Math.min(rows, height - first) * width;
    if (pixels <= 0) break;
    if (start + pixels * samples > bytes.length) throw new Error('InvalidTiffStrip');
    for (let index = 0; index < pixels; index++) {
      const from = start + index * samples;
      const to = (first * width + index) * 4;
      const value = bytes[from];
      for (let channel = 0; channel < 3; channel++)
        rgba[to + channel] =
          kind === 2
            ? bytes[from + channel]
            : kind === 3
              ? palette[channel * 256 + value] >> 8
              : kind === 0
                ? 255 - value
                : value;
      rgba[to + 3] = 255;
    }
  }
  return { rgba, width, height };
}
