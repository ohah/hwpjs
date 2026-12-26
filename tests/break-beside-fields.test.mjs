import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const source = readFileSync(
  new URL('../legacy/rust/crates/hwp-core/tests/fixtures/noori.hwp', import.meta.url),
);
const things = {
  memo: { kind: 'memo', memo: { length: 1, author: '가' } },
  field: { kind: 'click-field', clickField: { guide: '이름', length: 0 } },
  reference: {
    kind: 'cross-reference',
    crossReference: { object: 'bookmark', content: 'page', name: '첫째', text: '12' },
  },
};

async function open(bytes) {
  const editor = await createExperimentalHwp5Editor(wasm, bytes);
  editor.enableHistoryDefault();
  const reference = (section, paragraph) =>
    editor.currentReferences(section, { first: paragraph, count: 1 }).references[0];
  const body = (section = 0) =>
    editor
      .paragraphFlow(section)
      .filter((row) => row.host === 'body')
      .map((row) => row.paragraph);
  return { editor, reference, body };
}
/** Puts each of the things into a later paragraph of the body than the one before it. */
function fill({ editor, reference, body }, names, from) {
  const held = [];
  let at = from;
  for (const name of names) {
    const rows = body();
    for (; at < rows.length; at++) {
      try {
        const options = { reference: reference(0, rows[at]), start: 0, ...things[name] };
        if (editor.insertControl(options).application === 'applied') break;
      } catch {
        /* An empty paragraph has no text for a memo. */
      }
    }
    assert.ok(at < rows.length, name);
    held.push(at++);
  }
  return held;
}

test('누름틀, 상호 참조, 메모가 있는 구역에서 쪽과 문단을 나눈다', async () => {
  for (const names of [
    ['field'],
    ['reference'],
    ['field', 'memo'],
    ['reference', 'field', 'memo'],
  ]) {
    const document = await open(source);
    fill(document, names, 2);
    const { editor, body } = document;
    const paragraph = body().at(-3),
      count = body().length;
    const place = { section: 0, paragraph, atUnit: 0 };
    editor.splitParagraphWithBreak({ ...place, kind: 'page' });
    assert.equal(body().length, count + 1, names.join());
    editor.undo();
    editor.splitParagraph(place);
    assert.equal(body().length, count + 1, names.join());
    editor.undo();
    editor.close();
  }
});

test('메모가 있는 구역을 나누면 메모는 제 표시가 있는 구역에 남는다', async () => {
  const document = await open(source);
  const [first, second] = fill(document, ['memo', 'memo', 'field'], 2);
  const { editor, reference, body } = document;
  const memos = (rows) => rows.filter((row) => row.memo_index != null).map((row) => row.memo_index);
  const before = memos(editor.paragraphFlow(0));
  assert.equal(before.length, 2);
  const options = { reference: reference(0, body()[second]), start: 0, kind: 'section-break' };
  assert.ok(first < second);
  assert.equal(editor.insertControl(options).application, 'applied');
  const saved = editor.save({ allowStaleLayout: true });
  editor.undo();
  assert.deepEqual(memos(editor.paragraphFlow(0)), before);
  editor.close();
  const { editor: opened } = await open(saved.bytes);
  const sides = [0, 1].map((section) => memos(opened.paragraphFlow(section)));
  assert.deepEqual(
    sides.map((side) => side.length),
    [1, 1],
  );
  assert.deepEqual(sides.flat().toSorted(), before.toSorted());
  opened.close();
});
