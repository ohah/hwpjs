import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';
import { movedText, planTextMove } from '../web/preview/text-move.mjs';

const wasmModule = await WebAssembly.compile(
  readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
async function open(format, name) {
  const runtime = createReaderRuntime({ wasmModule });
  let content;
  const send = async (message) => {
    const reply = await runtime.request(message);
    if (reply.error) throw Error(reply.error);
    if (reply.content?.paragraphs) content = reply.content;
    return reply;
  };
  const file = `legacy/rust/crates/hwp-core/tests/fixtures/${name}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`;
  await send({ kind: 'load', format, bytes: new Uint8Array(readFileSync(file)) });
  await send({ kind: 'enable' });
  const find = (text) => {
    const row = content.paragraphs.find((item) => item.text.includes(text));
    return { section: row.section, paragraph: row.paragraph, unit: row.text.indexOf(text) };
  };
  return {
    send,
    find,
    get content() {
      return content;
    },
    texts: () => content.paragraphs.map((row) => row.text),
    /** The size and weight of the letters of a text, as the page shows them. */
    look(text) {
      const { section, paragraph, unit } = find(text);
      const row = content.paragraphs.find(
        (item) => item.section === section && item.paragraph === paragraph,
      );
      const run = row.characterRanges.find((item) => unit >= item.start && unit < item.end);
      const { height, bold } = content.characterShapes.find(({ id }) => id === run.charShapeId);
      return { height, bold };
    },
    async move(from, to, place, copy = false) {
      const plan = planTextMove(content, { from, to, place, copy });
      if (!plan?.request) return plan;
      await send({ kind: 'replace-paragraph-ranges', ...plan.request });
      return movedText(plan, content);
    },
  };
}
const ahead = (place, units) => ({ ...place, unit: place.unit + units });
const slice = (document, { start, end }) =>
  document.content.paragraphs
    .find((row) => row.section === start.section && row.paragraph === start.paragraph)
    .text.slice(start.unit, end.unit);

for (const format of ['hwp5', 'hwpx']) {
  test(`${format}: text goes forward, backward and into a cell with its look, in one step`, async () => {
    const document = await open(format, 'noori');
    const before = document.texts();
    const from = document.find('한국형발사체(KSLV');
    const look = document.look('한국형발사체(KSLV');
    // Behind itself in the same paragraph, then ahead of its first place.
    const line = document.content.paragraphs.find(
      (row) => row.section === from.section && row.paragraph === from.paragraph,
    ).text;
    let moved = await document.move(from, ahead(from, 6), { ...from, unit: line.length });
    assert.equal(slice(document, moved), '한국형발사체');
    assert.equal(
      document.texts()[before.indexOf(line)],
      line.replace('한국형발사체', '') + '한국형발사체',
    );
    await document.send({ kind: 'undo' });
    assert.deepEqual(document.texts(), before);
    const cell = document.find('담당부서');
    moved = await document.move(from, ahead(from, 6), ahead(cell, 2));
    assert.equal(slice(document, moved), '한국형발사체');
    assert.ok(document.texts().some((text) => text.includes('담당한국형발사체부서')));
    assert.deepEqual(document.look('한국형발사체부서'), look);
    await document.send({ kind: 'undo' });
    assert.deepEqual(document.texts(), before);
  });

  test(`${format}: several paragraphs move past others, and a copy leaves them`, async () => {
    const document = await open(format, 'noori');
    const before = document.texts();
    const from = document.find('과학기술정보통신부(장관'),
      to = ahead(document.find('4월 27일'), 6),
      place = document.find('명칭선정절차');
    const moved = await document.move(from, to, place);
    const [first, last] = [moved.start, moved.end].map((at) =>
      document.content.paragraphs.find(
        (row) => row.section === at.section && row.paragraph === at.paragraph,
      ),
    );
    assert.ok(first.text.slice(moved.start.unit).startsWith('과학기술정보통신부(장관'));
    assert.ok(last.text.slice(0, moved.end.unit).endsWith('4월 27일'));
    assert.ok(last.text.slice(moved.end.unit).startsWith('명칭선정절차'));
    await document.send({ kind: 'undo' });
    assert.deepEqual(document.texts(), before);
    const copied = await document.move(from, ahead(from, 9), place, true);
    assert.equal(slice(document, copied), '과학기술정보통신부');
    assert.equal(
      document.texts().filter((text) => text.includes('과학기술정보통신부(장관')).length,
      1,
    );
    assert.ok(document.texts().some((text) => text.includes('과학기술정보통신부명칭선정절차')));
  });
}

test('글은 자기 안에 놓으면 그대로 있고, 링크가 든 글은 옮기지 않는다', async () => {
  const document = await open('hwpx', 'noori');
  const from = document.find('한국형발사체(KSLV');
  for (const units of [0, 2, 6])
    assert.equal(await document.move(from, ahead(from, 6), ahead(from, units)), null);
  const links = await open('hwpx', 'hyperlink');
  const row = links.content.paragraphs.find((item) => item.fieldLabels?.length);
  const at = { section: row.section, paragraph: row.paragraph, unit: 0 };
  const other = links.content.paragraphs.find(
    (item) => item !== row && item.section === row.section,
  );
  const plan = await links.move(
    at,
    { ...at, unit: row.text.length },
    { ...at, paragraph: other.paragraph },
  );
  assert.equal(plan.refused, 'field');
});
