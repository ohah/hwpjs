/** Packages whose parts are not compressed, as the engine writes a new document. */
const LOCAL = 0x04034b50,
  CENTRAL = 0x02014b50,
  END = 0x06054b50;
const encoder = new TextEncoder(),
  decoder = new TextDecoder('utf-8', { fatal: true });

let table = null;
function crc32(bytes) {
  table ??= Uint32Array.from({ length: 256 }, (_, value) => {
    for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
    return value;
  });
  let sum = 0xffffffff;
  for (const byte of bytes) sum = table[(sum ^ byte) & 255] ^ (sum >>> 8);
  return (sum ^ 0xffffffff) >>> 0;
}

/** The parts in their order, each `[name, bytes]`. */
export function readStoredZip(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== END) end--;
  if (end < 0) throw Error('InvalidPackage');
  const parts = [];
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (view.getUint32(at, true) !== CENTRAL || view.getUint16(at + 10, true) !== 0)
      throw Error('InvalidPackage');
    const size = view.getUint32(at + 24, true),
      name = view.getUint16(at + 28, true),
      local = view.getUint32(at + 42, true);
    const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    parts.push([
      decoder.decode(bytes.subarray(at + 46, at + 46 + name)),
      bytes.slice(start, start + size),
    ]);
    at += 46 + name + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return parts;
}

export function writeStoredZip(parts) {
  const chunks = [],
    central = [];
  let offset = 0;
  const header = (size, fields) => {
    const view = new DataView(new ArrayBuffer(size));
    for (const [at, width, value] of fields)
      if (width === 2) view.setUint16(at, value, true);
      else view.setUint32(at, value, true);
    return new Uint8Array(view.buffer);
  };
  for (const [name, content] of parts) {
    const label = encoder.encode(name),
      bytes = typeof content === 'string' ? encoder.encode(content) : content;
    // The names are UTF-8, and the date is the first of 1980.
    const own = [
      [0, 2, 20],
      [2, 2, 0x800],
      [8, 2, 0x21],
      [10, 4, crc32(bytes)],
      [14, 4, bytes.length],
      [18, 4, bytes.length],
      [22, 2, label.length],
    ];
    const moved = (by) => own.map(([at, width, value]) => [at + by, width, value]);
    chunks.push(header(30, [[0, 4, LOCAL], ...moved(4)]), label, bytes);
    central.push(header(46, [[0, 4, CENTRAL], [4, 2, 20], ...moved(6), [42, 4, offset]]), label);
    offset += 30 + label.length + bytes.length;
  }
  const size = central.reduce((sum, chunk) => sum + chunk.length, 0);
  chunks.push(
    ...central,
    header(22, [
      [0, 4, END],
      [8, 2, parts.length],
      [10, 2, parts.length],
      [12, 4, size],
      [16, 4, offset],
    ]),
  );
  const output = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    output.set(chunk, at);
    at += chunk.length;
  }
  return output;
}
