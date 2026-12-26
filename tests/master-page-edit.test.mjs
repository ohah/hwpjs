import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createNewDocumentBytes } from '../js/new-document.mjs';
import { partText, readPackageParts } from '../web/preview/package-parts.mjs';
import { createReaderRuntime } from '../web/preview/reader-runtime.mjs';

const wasm = readFileSync(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const wasmModule = await WebAssembly.compile(wasm);
const NUMBER = '\ufffc';

async function open(bytes) {
  const editor = await createHwpxEditor(wasm);
  editor.open(bytes ?? (await createNewDocumentBytes(wasm, 'hwpx')));
  editor.enableHistoryDefault();
  const insert = (options, section = 0, paragraph = 1) => {
    const { owner, ...place } = editor.inlineObjectOwner({ section, paragraph });
    const expected_text = place.expected_text ?? place.text;
    const target = { section, paragraph, owner, unit: 0, expected_text };
    return editor.insertControl({ target, ...options });
  };
  const change = (masterPage, ...place) => {
    const result = insert({ kind: 'master-page', masterPage }, ...place);
    assert.equal(result.application, 'applied', result.error);
  };
  return { editor, insert, change };
}
const parts = async (editor) => {
  const all = readPackageParts(editor.save());
  const text = async (name) => partText(await all.get(name));
  return {
    names: [...all.keys()].filter((name) => /masterpage/i.test(name)),
    section: await text('Contents/section0.xml'),
    manifest: await text('Contents/content.hpf'),
  };
};

test('바탕쪽을 넣고 고치고 되돌리고 다시 연다', async () => {
  const { editor, change } = await open();
  assert.deepEqual(editor.masterPages(0), []);
  assert.equal(editor.masterPageStamp(), 0);
  change({
    pages: 'odd',
    lines: [`책 이름 <1> ${NUMBER}`, ''],
    alignment: 'right',
    position: 'bottom',
  });
  const [made] = editor.masterPages(0);
  assert.deepEqual(
    [made.pages, made.lines, made.alignment, made.position],
    ['odd', [`책 이름 <1> ${NUMBER}`, ''], 'right', 'bottom'],
  );
  const stamp = editor.masterPageStamp();
  assert.notEqual(stamp, 0);
  const file = await parts(editor);
  assert.equal(file.names.length, 1);
  assert.match(file.section, /masterPageCnt="1"/);
  assert.match(file.manifest, /<opf:item[^>]*href="Contents\/masterpage0\.xml"/);

  const again = await open(editor.save());
  assert.deepEqual(again.editor.masterPages(0), editor.masterPages(0));
  again.editor.close?.();

  // The other pages get one of their own, and only the first goes away again.
  change({ pages: 'even', lines: ['짝수 쪽'] });
  assert.deepEqual(
    editor.masterPages(0).map((page) => page.pages),
    ['odd', 'even'],
  );
  const [{ index }] = editor.masterPages(0)[1].texts;
  change({ pages: 'even', texts: [{ index, text: '고친 글 & 뜻' }] });
  assert.deepEqual(editor.masterPages(0)[1].lines, ['고친 글 & 뜻']);
  editor.undo();
  assert.deepEqual(editor.masterPages(0)[1].lines, ['짝수 쪽']);
  editor.undo();
  assert.equal(editor.masterPageStamp(), stamp);
  change({ pages: 'odd', remove: true });
  assert.deepEqual(editor.masterPages(0), []);
  assert.equal(editor.masterPageStamp(), 0);
  const empty = await parts(editor);
  assert.deepEqual(empty.names, []);
  assert.match(empty.section, /masterPageCnt="0"/);
  assert.doesNotMatch(empty.manifest, /masterpage/);
  editor.undo();
  assert.equal(editor.masterPages(0).length, 1);
});

test('구역을 나눈 뒤에는 바꾼 구역의 바탕쪽만 달라진다', async () => {
  const { editor, insert, change } = await open(
    readFileSync(
      new URL('../legacy/rust/crates/hwp-core/tests/fixtures/noori.hwpx', import.meta.url),
    ),
  );
  change({ pages: 'both', lines: ['처음'] });
  const last = editor.sectionParagraphCount?.(0) ?? 40;
  const place = Array.from({ length: last }, (_, index) => index + 2).find((paragraph) => {
    try {
      return insert({ kind: 'section-break' }, 0, paragraph).application === 'applied';
    } catch {
      return false;
    }
  });
  assert.ok(place);
  // Both sections go on with the same master page until one of them changes.
  assert.deepEqual(editor.masterPages(1), editor.masterPages(0));
  change({ pages: 'both', lines: ['다음 구역'] }, 1, place);
  assert.deepEqual(editor.masterPages(0)[0].lines, ['처음']);
  assert.deepEqual(editor.masterPages(1)[0].lines, ['다음 구역']);
  change({ pages: 'both', remove: true }, 1, place);
  assert.deepEqual([editor.masterPages(0).length, editor.masterPages(1).length], [1, 0]);
  const refused = insert({ kind: 'master-page', masterPage: { pages: 'odd', remove: true } });
  assert.equal(refused.error, 'MissingMasterPage');
});

test('HWP 문서의 바탕쪽은 고칠 수 없다고 답한다', async () => {
  const reader = createReaderRuntime({ wasmModule });
  const file = 'legacy/rust/crates/hwp-core/tests/fixtures/table-bug.hwp';
  await reader.request({ kind: 'load', format: 'hwp5', bytes: new Uint8Array(readFileSync(file)) });
  const reply = await reader.request({ kind: 'document-properties' });
  assert.equal(reply.error, undefined);
  assert.equal(reply.masterPages, null);
});

test('화면은 새로 넣은 바탕쪽을 종이의 여백에 그린다', async () => {
  const { editor, change } = await open();
  change({ pages: 'both', lines: [`- ${NUMBER} -`], alignment: 'center', position: 'bottom' });
  const reader = createReaderRuntime({ wasmModule });
  const { content } = await reader.request({ kind: 'load', format: 'hwpx', bytes: editor.save() });
  assert.equal(content.masterPageStamp, editor.masterPageStamp());
  await reader.request({ kind: 'enable' });
  const { masterPages } = await reader.request({ kind: 'document-properties' });
  assert.deepEqual(masterPages[0][0].lines, [`- ${NUMBER} -`]);
  const { pages } = await reader.request({ kind: 'master-pages' });
  const { key } = pages.masters[0];
  const reply = await reader.request({ kind: 'master-page-content', key, number: 7, total: 9 });
  assert.equal(reply.error, undefined);
  const { drawings, paragraphs } = reply.scene;
  assert.equal(paragraphs.find((row) => row.drawingText).text, '- 7 -');
  // From the lower edge of the paper, over the width of the body.
  assert.deepEqual(drawings[0].source.position.relations, [0, 1, 2, 0]);
  assert.ok(drawings[0].source.geometry.vertical_offset > 0);
});
