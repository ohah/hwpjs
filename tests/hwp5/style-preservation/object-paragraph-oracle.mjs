// Independent oracle for a paragraph whose controls own records. It reads the
// saved file on its own and never uses product offsets or snapshots.
import assert from 'node:assert/strict';
import { inspect, paragraphRecords, records } from './text-record-oracle.mjs';
import { scopes } from './structure-record-oracle.mjs';

const extended = new Set([1, 2, 3, 11, 12, 14, 15, 16, 17, 18, 21, 22, 23]);
const wide = (code) => code < 32 && ![0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31].includes(code);

export function tokens(text) {
  const rows = [];
  for (let unit = 0; unit < text.length / 2;) {
    const code = text.readUInt16LE(unit * 2),
      units = wide(code) ? 8 : 1;
    rows.push({ unit, code, units });
    unit += units;
  }
  return rows;
}

function read(bytes, index) {
  const { all, at, end, head, direct } = paragraphRecords(bytes, index),
    level = head.level + 1;
  const one = (tag) => direct.find((row) => row.level === level && row.tag === tag)?.payload;
  const controls = [];
  for (const row of direct)
    if (row.level === level && row.tag === 71) controls.push([row]);
    else if (row.level > level) controls.at(-1).push(row);
  const text = one(67)?.length ? one(67) : Buffer.from('\r', 'utf16le');
  const runs = one(68);
  const style = (unit) => {
    let id = null;
    for (let i = 0; i < runs.length; i += 8)
      if (runs.readUInt32LE(i) <= unit) id = runs.readUInt32LE(i + 4);
    return id;
  };
  const header = head.payload,
    { parents, owners } = scopes(all);
  return {
    all,
    at,
    end,
    text,
    style,
    lines: one(69),
    ranges: one(70),
    controls: controls.map((rows) => Buffer.concat(rows.map((row) => row.raw))),
    nested: controls.map((rows) => rows.filter((row) => row.tag === 66).length),
    units: header.readUInt32LE(0) & 0x7fffffff,
    last: header.readUInt32LE(0) >>> 31 === 1,
    // Some files do not flag their last paragraphs, so the oracle looks itself.
    closing: !all.some(
      (row, i) =>
        i > at && row.tag === 66 && parents[i] === parents[at] && owners[i] === owners[at],
    ),
    mask: header.readUInt32LE(4),
    shape: header.readUInt16LE(8),
    styleId: header[10],
    flags: header[11],
    id: header.readUInt32LE(18),
    lineCount: header.readUInt16LE(16),
  };
}

const sum = (values) => values.reduce((total, value) => total + value, 0);
const listCount = (section, index) => {
  const { all, at } = paragraphRecords(section, index),
    owner = scopes(all).owners[at];
  return owner === -1 ? null : all[owner].payload.readUInt16LE(0);
};
const outside = (section, from, to) => {
  const all = records(section),
    owner = scopes(all).owners[from];
  return [...all.slice(0, from), ...all.slice(to)].map((row) =>
    row === all[owner] ? row.payload.subarray(2).toString('hex') : row.raw.toString('hex'),
  );
};

/** Tabs and every control that owns records, among them section and column settings. */
export function hasControls(input, section, paragraph) {
  const rows = tokens(read(inspect(input).sections[section].bytes, paragraph).text);
  return rows.some((row) => row.units === 8);
}

/** The paragraph after this one and the cells it holds, whoever owns it. */
export function afterObjects(input, section, paragraph) {
  return paragraph + 1 + sum(read(inspect(input).sections[section].bytes, paragraph).nested);
}

/** Positions between tokens, without the section and column settings at the front. */
export function splitUnits(input, section, paragraph) {
  const rows = tokens(read(inspect(input).sections[section].bytes, paragraph).text);
  const first = rows.findLast((row) => row.code === 2);
  return rows.map((row) => row.unit).filter((unit) => !first || unit >= first.unit + first.units);
}

/** Returns the flat index of the new paragraph. */
export function verifyObjectSplit(input, output, section, paragraph, unit) {
  const before = inspect(input),
    after = inspect(output);
  for (const [path, bytes] of before.streams)
    if (path !== before.sections[section].path)
      assert(bytes.equals(after.streams.get(path)), `changed stream ${path}`);
  const source = read(before.sections[section].bytes, paragraph),
    left = read(after.sections[section].bytes, paragraph);
  const kept = tokens(source.text).filter(
    (row) => extended.has(row.code) && row.unit < unit,
  ).length;
  assert.equal(left.controls.length, kept);
  const index = paragraph + 1 + sum(left.nested),
    right = read(after.sections[section].bytes, index);
  assert(
    left.text.equals(Buffer.concat([source.text.subarray(0, unit * 2), Buffer.from([13, 0])])),
  );
  assert(right.text.equals(source.text.subarray(unit * 2)));
  assert.deepEqual([...left.controls, ...right.controls], source.controls);
  for (let at = 0; at < source.units - 1; at++)
    assert.equal(at < unit ? left.style(at) : right.style(at - unit), source.style(at));
  for (const side of [left, right]) {
    assert.equal(side.units, side.text.length / 2);
    assert.equal(side.shape, source.shape);
    assert.equal(side.styleId, source.styleId);
    assert.equal(side.lineCount * 36, side.lines?.length ?? 0);
    const present = new Set(tokens(side.text).map((row) => row.code));
    for (const { code } of tokens(source.text))
      if (code < 32)
        assert.equal((side.mask >>> code) & 1, present.has(code) ? (source.mask >>> code) & 1 : 0);
  }
  assert.deepEqual([left.id, left.flags, left.last], [source.id, source.flags, false]);
  assert.deepEqual([right.flags, right.last], [0, source.closing]);
  const used = before.sections.flatMap((row) =>
    records(row.bytes)
      .filter((record) => record.tag === 66)
      .map((record) => record.payload.readUInt32LE(18)),
  );
  assert(right.id !== 0 && !used.includes(right.id));
  assert.deepEqual(
    outside(after.sections[section].bytes, left.at, right.end),
    outside(before.sections[section].bytes, source.at, source.end),
  );
  const count = listCount(before.sections[section].bytes, paragraph);
  assert.equal(
    listCount(after.sections[section].bytes, paragraph),
    count === null ? null : count + 1,
  );
  return index;
}

/** The pair that was joined, given by the flat indices of both sides. */
export function verifyObjectJoin(input, output, section, paragraph, next) {
  const before = inspect(input),
    after = inspect(output);
  const first = read(before.sections[section].bytes, paragraph),
    second = read(before.sections[section].bytes, next),
    joined = read(after.sections[section].bytes, paragraph);
  assert.equal(first.end, second.at);
  assert(joined.text.equals(Buffer.concat([first.text.subarray(0, -2), second.text])));
  assert.deepEqual(joined.controls, [...first.controls, ...second.controls]);
  const units = first.units - 1;
  for (let at = 0; at < joined.units; at++)
    assert.equal(joined.style(at), at < units ? first.style(at) : second.style(at - units));
  assert.deepEqual(
    [joined.id, joined.flags, joined.shape, joined.styleId, joined.last, joined.mask],
    [
      first.id,
      first.flags,
      first.shape,
      first.styleId,
      second.closing,
      (first.mask | second.mask) >>> 0,
    ],
  );
  assert.deepEqual(
    outside(after.sections[section].bytes, joined.at, joined.end),
    outside(before.sections[section].bytes, first.at, second.end),
  );
  // Lines stay only when the other side was empty and the format is the same.
  const lines =
    second.units === 1
      ? first.lines
      : first.units === 1 && first.shape === second.shape
        ? second.lines
        : undefined;
  assert.equal(joined.lineCount * 36, joined.lines?.length ?? 0);
  if (joined.lines) assert(joined.lines.equals(lines));
  const count = listCount(before.sections[section].bytes, paragraph);
  assert.equal(
    listCount(after.sections[section].bytes, paragraph),
    count === null ? null : count - 1,
  );
}
