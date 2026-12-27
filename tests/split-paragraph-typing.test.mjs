// Enter, type, Enter, Backspace: what somebody writing does in one paragraph. The new text looks like
// the text around it, no other paragraph changes, and joining the parts gives the paragraph back.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { crc32, inflateRawSync } from 'node:zlib';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const root = new URL('../', import.meta.url);
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? new URL('packages/hwpjs/dist/hwpjs.wasm', root)),
);
const fixture = (name) => readFile(new URL('apps/docs/docs/public/editor/fixtures/' + name, root));

/** The archive with another first section. Entries are stored, which every reader accepts. */
const withSection = (bytes, xml) => {
  let end = bytes.length - 22;
  while (bytes.readUInt32LE(end) !== 0x06054b50) end--;
  const count = bytes.readUInt16LE(end + 10);
  const files = [];
  const directory = [];
  let offset = 0;
  for (let at = bytes.readUInt32LE(end + 16), left = count; left--;) {
    const size = bytes.readUInt16LE(at + 28);
    const name = bytes.subarray(at + 46, at + 46 + size);
    const local = bytes.readUInt32LE(at + 42);
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const packed = bytes.subarray(start, start + bytes.readUInt32LE(at + 20));
    const data =
      name.toString() === 'Contents/section0.xml'
        ? Buffer.from(xml)
        : bytes.readUInt16LE(at + 10) === 8
          ? inflateRawSync(packed)
          : packed;
    const entry = Buffer.alloc(26);
    entry.writeUInt16LE(20, 0);
    entry.writeUInt32LE(crc32(data), 10);
    entry.writeUInt32LE(data.length, 14);
    entry.writeUInt32LE(data.length, 18);
    entry.writeUInt16LE(size, 22);
    files.push(Buffer.from('PK\x03\x04', 'latin1'), entry, name, data);
    const row = Buffer.alloc(42);
    row.writeUInt16LE(20, 0);
    entry.copy(row, 2);
    row.writeUInt32LE(offset, 38);
    directory.push(Buffer.from('PK\x01\x02', 'latin1'), row, name);
    offset += 30 + size + data.length;
    at += 46 + size + bytes.readUInt16LE(at + 30) + bytes.readUInt16LE(at + 32);
  }
  const list = Buffer.concat(directory);
  const tail = Buffer.alloc(22);
  tail.writeUInt32LE(0x06054b50, 0);
  tail.writeUInt16LE(count, 8);
  tail.writeUInt16LE(count, 10);
  tail.writeUInt32LE(list.length, 12);
  tail.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, list, tail]);
};
const section = (body) =>
  `<hs:sec xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph">${body}</hs:sec>`;
const p = (content) => `<hp:p id="0" paraPrIDRef="0" styleIDRef="0">${content}</hp:p>`;
const run = (content, shape = 0) => `<hp:run charPrIDRef="${shape}">${content}</hp:run>`;
const t = (text) => `<hp:t>${text}</hp:t>`;
const begin = (id) =>
  `<hp:ctrl><hp:fieldBegin id="${id}" type="CLICK_HERE" name="본문" editable="1" dirty="0" zorder="1" fieldid="${id}"/></hp:ctrl>`;
const close = (id) => `<hp:ctrl><hp:fieldEnd beginIDRef="${id}" fieldid="${id}"/></hp:ctrl>`;

const open = async (bytes, format = 'hwpx') => {
  const reader = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await reader.request(message);
    assert.equal(reply.error, undefined, `${message.kind}: ${reply.error}`);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  await send({ kind: 'load', format, bytes: new Uint8Array(bytes) });
  await send({ kind: 'enable' });
  const row = (paragraph) => content.paragraphs.find((item) => item.paragraph === paragraph);
  return {
    row,
    rows: () => content.paragraphs,
    async enter(paragraph, unit) {
      const reply = await send({
        kind: 'split',
        section: 0,
        paragraph,
        atUnit: unit,
        endUnit: unit,
        ...(row(paragraph).anchoredSplitAvailable ? { anchored: true } : {}),
      });
      return reply.splitTarget?.paragraph ?? paragraph + 1;
    },
    type: (paragraph, unit, text) =>
      send({ kind: 'splice', section: 0, paragraph, startUnit: unit, endUnit: unit, text }),
    join: (paragraph, rightParagraph) =>
      send({ kind: 'merge', section: 0, paragraph, rightParagraph }),
    async reopen() {
      const { bytes: saved } = await send({
        kind: 'save',
        ...(format === 'hwp5' ? { allowStaleLayout: true } : {}),
      });
      return open(saved, format);
    },
  };
};
const shapeAt = (row, unit) =>
  row.characterRanges.find((range) => range.start <= unit && unit < range.end).charShapeId;
const editable = (row) => [row.text, row.editable, row.fieldLabels.length];

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: text typed on a new line looks like the text at the caret`, async () => {
    const editor = await open(
      await fixture('charshape.' + (format === 'hwp5' ? 'hwp' : 'hwpx')),
      format,
    );
    const mixed = editor
      .rows()
      .find((row) => row.characterRanges?.length > 1 && row.characterRanges.at(-1).end > 2);
    if (!mixed) {
      // Every line of this file has one shape, so join two of them first.
      const [one, two] = editor.rows().filter((row) => row.text.length > 1);
      await editor.join(one.paragraph, two.paragraph);
    }
    const row = mixed ?? editor.rows().find((item) => item.characterRanges?.length > 1);
    const last = row.characterRanges.filter((range) => range.end > range.start).at(-1);
    const unit = last.start + 1;
    const made = await editor.enter(row.paragraph, unit);
    await editor.type(made, 0, '새');
    assert.equal(shapeAt(editor.row(made), 0), last.charShapeId);
    const end = await editor.enter(made, editor.row(made).text.length);
    await editor.type(end, 0, '줄');
    assert.equal(shapeAt(editor.row(end), 0), last.charShapeId);
    const again = await editor.reopen();
    assert.equal(shapeAt(again.row(made), 0), last.charShapeId);
    assert.equal(shapeAt(again.row(end), 0), last.charShapeId);
  });

test('hwpx: saving an empty continuation before the first keystroke keeps the tail style', async () => {
  const live = await open(await fixture('charshape.hwpx'), 'hwpx');
  const row = live.row(2);
  const end = row.text.length;
  const tail = shapeAt(row, end - 1);
  assert.notEqual(tail, shapeAt(row, 0));
  const made = await live.enter(row.paragraph, end);
  const reopened = await live.reopen();
  for (const editor of [live, reopened]) {
    await editor.type(made, 0, '첫');
    assert.equal(editor.row(made).text, '첫');
    assert.equal(shapeAt(editor.row(made), 0), tail);
    const saved = await editor.reopen();
    assert.equal(shapeAt(saved.row(made), 0), tail);
  }
});

const form = section(
  p(run('<hp:line/>' + begin(7)) + run(t('첫 줄이다'), 1)) +
    p(run(t('가나다라'))) +
    p(run(t('앞') + '<hp:line/>' + t('뒤'))) +
    p(run(t('빈<hp:fwSpace/>칸'))) +
    p(run(t('끝 줄') + close(7))) +
    p(run(t('밖'))),
);

for (const [name, paragraph, unit] of [
  ['the first line, behind its object and field start', 0, 3],
  ['a line in the middle', 1, 2],
  ['a line with an object', 2, 2],
  ['a line with a fixed-width space', 3, 1],
  ['the last line', 4, 1],
])
  test(`a form field stays open after Enter in ${name}`, async () => {
    const editor = await open(withSection(await fixture('charshape.hwpx'), form));
    const before = editor.rows().map(editable);
    const text = editor.row(paragraph).text;
    const made = await editor.enter(paragraph, unit);
    const others = editor
      .rows()
      .filter((row) => row.paragraph !== paragraph && row.paragraph !== made)
      .map(editable);
    assert.deepEqual(
      others,
      before.filter((_, index) => index !== paragraph),
    );
    await editor.type(made, 0, '새');
    await editor.type(paragraph, unit, '줄');
    const next = await editor.enter(made, 1);
    await editor.type(next, 0, '또');
    const again = await editor.reopen();
    assert.deepEqual(
      [paragraph, made, next].map((index) => again.row(index).text),
      [text.slice(0, unit) + '줄', '새', '또' + text.slice(unit)],
    );
    await editor.join(made, next);
    await editor.join(paragraph, made);
    assert.equal(editor.row(paragraph).text, text.slice(0, unit) + '줄새또' + text.slice(unit));
    assert.deepEqual(
      editor.rows().map((row) => row.fieldLabels.length + Number(row.plainEditable)),
      [1, 1, 1, 1, 1, 1],
    );
  });

// The text decides which table formulas are calculated again, so a new line has to have a place too.
for (const format of ['hwpx', 'hwp5'])
  test(`${format}: a new line in a document with table formulas takes text`, async () => {
    const editor = await open(
      await fixture('chart.' + (format === 'hwp5' ? 'hwp' : 'hwpx')),
      format,
    );
    const row = editor.rows().find((item) => item.text.startsWith('차트를 조건에'));
    const { text, paragraph } = row;
    const others = () =>
      editor
        .rows()
        .filter((item) => !/차트를 조건에|^새 줄|^또/.test(item.text))
        .map((item) => item.text);
    const before = others();
    const made = await editor.enter(paragraph, text.length);
    await editor.type(made, 0, '새 줄');
    const next = await editor.enter(made, 3);
    await editor.type(next, 0, '또');
    assert.deepEqual(others(), before);
    const again = await editor.reopen();
    assert.deepEqual(
      [paragraph, made, next].map((index) => again.row(index).text),
      [text, '새 줄', '또'],
    );
    await editor.join(made, next);
    await editor.join(paragraph, made);
    assert.equal(editor.row(paragraph).text, `${text}새 줄또`);
  });

for (const format of ['hwpx', 'hwp5'])
  test(`${format}: the empty first line of a document with formulas splits and joins`, async () => {
    const editor = await open(
      await fixture('chart.' + (format === 'hwp5' ? 'hwp' : 'hwpx')),
      format,
    );
    // The section and column settings come before the caret in HWP5.
    const { text } = editor.row(0);
    assert.equal(text.replaceAll('\ufffc', ''), '');
    const made = await editor.enter(0, text.length * (format === 'hwp5' ? 8 : 1));
    await editor.type(made, 0, '첫 글');
    assert.equal((await editor.reopen()).row(made).text, '첫 글');
    await editor.join(0, made);
    assert.equal(editor.row(0).text, `${text}첫 글`);
  });
