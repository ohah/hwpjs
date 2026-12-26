/**
 * A TrueType font without shapes, made here. Some readers refuse text in a font that is not part of
 * the file, and this one says nothing but how wide and how high an empty letter is.
 */
const UNITS = 1000,
  ASCENT = 850,
  DESCENT = -150;

const words = (...values) =>
  Uint8Array.from(values.flatMap((value) => [(value >> 8) & 255, value & 255]));
const long = (value) => [Math.floor(value / 65536) & 0xffff, value & 0xffff];

const tables = () => [
  // Glyph 0 is the one for what is missing. Both have no outline.
  ['cmap', words(0, 1, 3, 1, ...long(12), 4, 24, 0, 2, 2, 0, 0, 0xffff, 0, 0xffff, 1, 0)],
  ['glyf', words(0, 0)],
  [
    'head',
    words(
      ...long(0x10000),
      ...long(0x10000),
      ...long(0),
      ...long(0x5f0f3cf5),
      3,
      UNITS,
      ...long(0),
      ...long(0),
      ...long(0),
      ...long(0),
      0,
      DESCENT,
      UNITS,
      ASCENT,
      0,
      8,
      2,
      0,
      0,
    ),
  ],
  ['hhea', words(1, 0, ASCENT, DESCENT, 0, UNITS, 0, 0, UNITS, 1, 0, 0, 0, 0, 0, 0, 0, 2)],
  ['hmtx', words(UNITS, 0, UNITS, 0)],
  ['loca', words(0, 0, 0)],
  ['maxp', words(1, 0, 2, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0)],
  [
    'post',
    words(3, 0, ...long(0), 0, 0, ...long(0), ...long(0), ...long(0), ...long(0), ...long(0)),
  ],
];
const padded = (length) => Math.ceil(length / 4) * 4;
function checksum(bytes) {
  let sum = 0;
  for (let at = 0; at < bytes.length; at += 4)
    sum =
      (sum +
        ((bytes[at] << 24) |
          ((bytes[at + 1] ?? 0) << 16) |
          ((bytes[at + 2] ?? 0) << 8) |
          (bytes[at + 3] ?? 0))) >>>
      0;
  return sum;
}

export function emptyFont() {
  const list = tables(),
    start = 12 + list.length * 16,
    total = list.reduce((sum, [, bytes]) => sum + padded(bytes.length), start),
    font = new Uint8Array(total),
    view = new DataView(font.buffer);
  view.setUint32(0, 0x10000);
  // The search fields for eight tables.
  for (const [index, value] of [8, 128, 3, 0].entries()) view.setUint16(4 + index * 2, value);
  let at = start,
    head = 0;
  for (const [index, [tag, bytes]] of list.entries()) {
    const row = 12 + index * 16;
    for (let letter = 0; letter < 4; letter++) font[row + letter] = tag.charCodeAt(letter);
    view.setUint32(row + 4, checksum(bytes));
    view.setUint32(row + 8, at);
    view.setUint32(row + 12, bytes.length);
    font.set(bytes, at);
    if (tag === 'head') head = at;
    at += padded(bytes.length);
  }
  view.setUint32(head + 8, (0xb1b0afba - checksum(font)) >>> 0);
  return font;
}
