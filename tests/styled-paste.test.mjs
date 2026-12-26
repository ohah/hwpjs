import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { pasteLook, selectionLines } from '../web/preview/styled-clipboard.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const fixtures = 'legacy/rust/crates/hwp-core/tests/fixtures/';
async function open(format, bytes) {
  const runtime = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  await send({ kind: 'load', format, bytes });
  await send({ kind: 'enable' });
  return {
    send,
    get content() {
      return content;
    },
    row: (paragraph) =>
      content.paragraphs.find((p) => p.section === 0 && p.paragraph === paragraph),
    async save() {
      const allow = format === 'hwp5' ? { allowStaleLayout: true } : {};
      return new Uint8Array((await send({ kind: 'save', ...allow })).bytes);
    },
  };
}
const file = (format, name) =>
  open(
    format,
    new Uint8Array(readFileSync(`${fixtures}${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`)),
  );
/** The shapes of a paragraph as people see them. */
const seen = (document, paragraph) =>
  selectionLines(document.content, [
    { section: 0, paragraph, startUnit: 0, endUnit: document.row(paragraph).text.length },
  ])[0].runs.map(({ text, character }) => [
    text,
    character.size,
    character.bold,
    character.italic,
    character.underline?.kind,
    character.strike?.enabled,
    character.textColor,
    character.fonts?.hangul?.name,
  ]);
async function paste(document, lines, at) {
  const { text } = document.row(at.paragraph);
  const place = { section: 0, paragraph: at.paragraph, unit: at.unit ?? text.length };
  const look = pasteLook(document.content, place, place, lines);
  const unit = document.row(at.paragraph).sourceOffsets?.findLast((o) => o.at <= place.unit);
  const source = unit ? unit.source + place.unit - unit.at : place.unit;
  await document.send({
    kind: 'replace-paragraph-ranges',
    ranges: [{ section: 0, paragraph: at.paragraph, startUnit: source, endUnit: source }],
    text: lines.map((line) => line.runs.map((run) => run.text).join('')).join('\n'),
    look,
  });
  return look;
}

for (const format of ['hwp5', 'hwpx']) {
  const other = format === 'hwp5' ? 'hwpx' : 'hwp5';
  test(`${format}: text goes back into its document with the same shapes in one undo step`, async () => {
    const document = await file(format, 'charshape');
    const before = document.content.paragraphs.map((row) => row.text);
    const copied = seen(document, 1);
    assert.ok(new Set(copied.map(String)).size > 1, 'the copied paragraph has several looks');
    const lines = selectionLines(document.content, [
      { section: 0, paragraph: 1, startUnit: 0, endUnit: document.row(1).text.length },
      { section: 0, paragraph: 2, startUnit: 0, endUnit: document.row(2).text.length },
    ]);
    const third = seen(document, 2);
    const last = document.content.paragraphs.length - 1;
    const look = await paste(document, lines, { paragraph: last });
    assert.ok(look.runs.every((run) => run.id !== undefined && !run.patch));
    const target = before[last] ? seen(document, last).slice(-copied.length) : seen(document, last);
    assert.deepEqual(
      target.map((run) => run.slice(1)),
      copied.map((run) => run.slice(1)),
    );
    assert.deepEqual(seen(document, last + 1), third);
    const reopened = await open(format, await document.save());
    assert.deepEqual(seen(reopened, last + 1), third);
    await document.send({ kind: 'undo' });
    assert.deepEqual(
      document.content.paragraphs.map((row) => row.text),
      before,
    );
  });

  test(`${format}: another document takes the values over`, async () => {
    const from = await file(other, 'charshape'),
      to = await file(format, 'noori');
    const lines = selectionLines(from.content, [
      { section: 0, paragraph: 1, startUnit: 0, endUnit: from.row(1).text.length },
    ]);
    const at = to.content.paragraphs.find(
      (row) =>
        row.editable &&
        row.selectionOwner?.endsWith(':body') &&
        /^[^\ufffc]{12,}$/.test(row.text),
    );
    await paste(to, lines, { paragraph: at.paragraph });
    const shown = seen(to, at.paragraph).slice(-lines[0].runs.length);
    assert.deepEqual(shown, seen(from, 1));
  });

  test(`${format}: whole paragraphs keep their alignment, and the paragraph around them its own`, async () => {
    const document = await file(format, 'charshape');
    const alignment = (paragraph) => document.row(paragraph).paragraphShape.alignment;
    await document.send({
      kind: 'paragraph-alignment',
      section: 0,
      paragraph: 2,
      alignment: 'CENTER',
    });
    const [own, centered] = [alignment(3), alignment(2)];
    assert.notEqual(own, centered);
    const whole = (paragraph) => ({
      section: 0,
      paragraph,
      startUnit: 0,
      endUnit: document.row(paragraph).text.length,
    });
    const lines = selectionLines(document.content, [whole(2), whole(2), whole(2)]);
    await paste(document, lines, { paragraph: 3, unit: 1 });
    assert.deepEqual([3, 4, 5].map(alignment), [own, centered, own]);
  });
}
