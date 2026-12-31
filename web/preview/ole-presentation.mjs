// The picture that an OLE object keeps of itself, so that a reader can show it without its program.
const SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const LAST = 0xfffffff0;
const METAFILE = 3;
const PLACEABLE = 0x9ac6cdd7;
const MAX_SECTORS = 1 << 20;
// Class stored in the root entry of the old Contents-only chart.
const CHART = [
  0x80, 0x15, 0x72, 0x5a, 0xf0, 0x5a, 0xce, 0x11, 0x83, 0x84, 0x00, 0x20, 0xaf, 0x23, 0x37, 0xf2,
];

const signed = (bytes, at) => SIGNATURE.every((value, index) => bytes[at + index] === value);

/** The streams of a compound file by name. A stream is read when it is asked for. */
function compoundStreams(bytes) {
  const fail = () => {
    throw new Error('InvalidOleObject');
  };
  if (bytes.length < 512 || !signed(bytes, 0)) fail();
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = (at) => (at + 4 <= bytes.length ? view.getUint32(at, true) : fail());
  const shift = view.getUint16(30, true),
    small = view.getUint16(32, true);
  if (![9, 12].includes(shift) || small !== 6) fail();
  const size = 1 << shift;
  const chain = (start, next, width, read) => {
    const chunks = [],
      seen = new Set();
    for (let at = start; at < LAST; at = next(at)) {
      if (chunks.length >= MAX_SECTORS || seen.has(at)) fail();
      seen.add(at);
      const chunk = read(at);
      if (chunk.length !== width) fail();
      chunks.push(chunk);
    }
    const out = new Uint8Array(chunks.length * width);
    for (const [index, chunk] of chunks.entries()) out.set(chunk, index * width);
    return out;
  };
  const sector = (index) => bytes.subarray((index + 1) * size, (index + 2) * size);
  const fat = [];
  for (let index = 0; index < 109; index++) {
    const at = u32(76 + index * 4);
    if (at < LAST) fat.push(at);
  }
  let more = u32(68);
  const visited = new Set();
  while (more < LAST) {
    if (fat.length > MAX_SECTORS || visited.has(more)) fail();
    visited.add(more);
    const at = (more + 1) * size;
    for (let index = 0; index < size / 4 - 1; index++) {
      const value = u32(at + index * 4);
      if (value < LAST) fat.push(value);
    }
    more = u32(at + size - 4);
  }
  const next = (index) => {
    const table = fat[Math.floor(index / (size / 4))];
    return table === undefined ? fail() : u32((table + 1) * size + (index % (size / 4)) * 4);
  };
  const large = (start) => chain(start, next, size, sector);
  const directory = large(u32(48)),
    rows = new DataView(directory.buffer);
  const entries = new Map();
  let root = null;
  for (let at = 0; at + 128 <= directory.length; at += 128) {
    const length = rows.getUint16(at + 64, true),
      kind = directory[at + 66];
    if (length < 2 || length > 64 || (kind !== 2 && kind !== 5)) continue;
    const name = String.fromCharCode(
      ...Array.from({ length: length / 2 - 1 }, (_, index) => rows.getUint16(at + index * 2, true)),
    );
    const entry = { start: rows.getUint32(at + 116, true), size: rows.getUint32(at + 120, true) };
    if (kind === 5) root ??= entry;
    else if (!entries.has(name)) entries.set(name, entry);
  }
  let mini = null;
  const read = ({ start, size: length }) => {
    if (length >= u32(56)) return large(start).subarray(0, length);
    if (!mini) {
      const table = large(u32(60));
      mini = { bytes: large(root?.start ?? LAST), table: new DataView(table.buffer) };
    }
    return chain(
      start,
      (index) =>
        index * 4 + 4 <= mini.table.byteLength ? mini.table.getUint32(index * 4, true) : fail(),
      64,
      (index) => mini.bytes.subarray(index * 64, index * 64 + 64),
    ).subarray(0, length);
  };
  function chartWithoutPicture() {
    const contents = entries.get('Contents');
    if (
      !root ||
      root.size !== 0 ||
      entries.size !== 1 ||
      !contents ||
      contents.size < 4096 ||
      directory.length < 256 ||
      directory[66] !== 5 ||
      directory[194] !== 2 ||
      !CHART.every((v, i) => directory[80 + i] === v) ||
      rows.getUint32(76, true) !== 1 ||
      rows.getUint32(252, true) !== 0 ||
      [196, 200, 204].some((at) => rows.getUint32(at, true) !== 0xffffffff)
    )
      return false;
    for (let at = 256; at < directory.length; at += 128) if (directory[at + 66] !== 0) return false;
    return read(contents).length === contents.size;
  }
  return {
    names: [...entries.keys()],
    read: (name) => read(entries.get(name)),
    chartWithoutPicture,
  };
}

/** A metafile with a head that tells how large its picture is. */
function placeable(data, width, height) {
  const out = new Uint8Array(22 + data.length),
    view = new DataView(out.buffer);
  view.setUint32(0, PLACEABLE, true);
  // The sizes of the object are in hundredths of a millimeter.
  view.setInt16(10, Math.min(32767, width), true);
  view.setInt16(12, Math.min(32767, height), true);
  view.setUint16(14, 2540, true);
  let sum = 0;
  for (let at = 0; at < 20; at += 2) sum ^= view.getUint16(at, true);
  view.setUint16(20, sum, true);
  out.set(data, 22);
  return out;
}

/** Whether the metafile sets a window of its own, which is what its picture fills. */
function hasWindow(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let at = 18; at + 6 <= data.length;) {
    const words = view.getUint32(at, true),
      type = view.getUint16(at + 4, true);
    if (type === 0x020c) return true;
    if (words < 3 || type === 0) return false;
    at += words * 2;
  }
  return false;
}

const ASPECTS = { CONTENT: 1, THUMB_NAIL: 2, ICON: 4, DOC_PRINT: 8 };

/**
 * The bytes of the metafile that shows an OLE object, or null when it keeps none. `bytes` may begin
 * with the length that Hangul puts in front of the compound file. `shown` names what the document
 * shows of the object.
 */
export function olePresentation(bytes, shown = 'CONTENT', detail) {
  const file = signed(bytes, 0) ? bytes : bytes.subarray(4);
  const streams = compoundStreams(file);
  const wanted = ASPECTS[shown] ?? ASPECTS.CONTENT;
  let other = null;
  for (const name of streams.names.filter((value) => /^.OlePres\d{3}$/.test(value)).sort()) {
    const data = streams.read(name),
      view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    if (data.length < 44) continue;
    // Only the numbered clipboard formats are pictures.
    if (![0xffffffff, 0xfffffffe].includes(view.getUint32(0, true))) continue;
    if (view.getUint32(4, true) !== METAFILE) continue;
    const device = view.getUint32(8, true);
    const at = 8 + Math.max(4, device);
    if (at + 28 > data.length) continue;
    const [width, height, size] = [16, 20, 24].map((offset) => view.getUint32(at + offset, true));
    const picture = data.subarray(at + 28, at + 28 + size);
    if (picture.length !== size || size < 18) continue;
    const made = () =>
      hasWindow(picture) || !width || !height ? picture.slice() : placeable(picture, width, height);
    if (view.getUint32(at, true) === wanted) return made();
    other ??= made;
  }
  if (other) return other();
  if (
    detail &&
    shown === 'CONTENT' &&
    (file === bytes ||
      new DataView(bytes.buffer, bytes.byteOffset, 4).getUint32(0, true) === file.length) &&
    streams.chartWithoutPicture()
  )
    detail.chartWithoutPicture = true;
  return null;
}
