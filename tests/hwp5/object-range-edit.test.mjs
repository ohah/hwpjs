// Deleting and replacing a range that holds tables, pictures, notes or whole fields.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createReaderRuntimeFactory,
  createWasmModuleLoader,
} from '../../packages/hwpjs/dist/runtime.js';
import {
  followingOwnerParagraph,
  ownerSelectionRanges,
  paragraphSelectionOwner,
} from '../../web/preview/paragraph-selection.mjs';
import { replacementRefusal } from '../../web/preview/object-range-edit.mjs';

const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();
const fixture = (name) =>
  readFile(new URL(`../../apps/docs/docs/public/editor/fixtures/${name}`, import.meta.url));

async function open(t, name) {
  const editor = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  t.after(() => editor.dispose());
  const load = (bytes) =>
    editor.load(Uint8Array.from(bytes), {
      format: name.endsWith('x') ? 'hwpx' : 'hwp5',
      editable: true,
    });
  await load(await fixture(name));
  const state = () => editor.getEditorState();
  const rows = () => state().content.paragraphs;
  const body = () =>
    rows().filter((row) => paragraphSelectionOwner(row) === `section:${row.section}:body`);
  const request = (message) =>
    editor.requestExperimental(message, { mutation: true, token: state().token });
  const edit = async (message) => {
    const result = await request(message);
    assert.equal(result.status, 'committed-with-snapshot', String(result.error));
  };
  const splice = ({ section, paragraph }, startUnit, endUnit, text) =>
    editor.dispatchCommand(core.SPLICE_TEXT_COMMAND, {
      target: core.createParagraphSelection(state(), { section, paragraph, startUnit, endUnit }),
      text,
    });
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  /** Undo and redo give back the same bytes, and the saved document opens with the same text. */
  const settle = async (before) => {
    const after = await save(),
      texts = rows().map((row) => row.text);
    await editor.undo();
    assert(before.equals(await save()));
    await editor.redo();
    assert(after.equals(await save()));
    await load(after);
    assert.deepEqual(
      rows().map((row) => row.text),
      texts,
    );
  };
  return { editor, state, rows, body, request, edit, splice, save, settle };
}
const at = (row, unit) => ({ section: row.section, paragraph: row.paragraph, unit });
const objects = (text) => text.replaceAll(/[^\ufffc]/g, '').length;

for (const format of ['hwp5', 'hwpx']) {
  const name = (stem) => `${stem}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`;

  test(`${format}: one splice takes a note away and puts text in its place`, async (t) => {
    const { body, splice, save, settle } = await open(t, name('footnote-endnote'));
    for (const text of ['', '새 글']) {
      const before = await save(),
        row = body()[0],
        unit = row.text.lastIndexOf('\ufffc'),
        result = await splice(row, unit, unit + 1, text);
      assert.equal(result.status, 'committed-with-snapshot', String(result.error));
      assert.equal(body()[0].text, row.text.slice(0, unit) + text + row.text.slice(unit + 1));
      await settle(before);
    }
  });

  test(`${format}: a whole body with tables becomes one paragraph`, async (t) => {
    const { rows, body, edit, save, settle } = await open(t, name('noori'));
    const before = await save(),
      first = body()[0],
      last = body().at(-1),
      start = format === 'hwp5' ? 2 : 0,
      ranges = ownerSelectionRanges(rows(), at(first, start), at(last, last.text.length));
    assert(ranges.length < rows().length, 'the cells of the tables stay out of the ranges');
    assert.equal(ranges.length, body().length);
    await edit({ kind: 'replace-paragraph-ranges', ranges, text: '첫 줄\n둘째 줄' });
    assert.equal(body().length, 2);
    assert.match(body()[0].text, /첫 줄$/);
    assert.equal(body()[1].text, '둘째 줄');
    assert.deepEqual(followingOwnerParagraph(rows(), at(body()[0], 0), 1), {
      section: 0,
      paragraph: body()[1].paragraph,
    });
    await settle(before);
  });

  test(`${format}: a gap in the ranges is refused and changes nothing`, async (t) => {
    const { body, request, rows, save } = await open(t, name('parashape'));
    const before = await save(),
      ranges = ownerSelectionRanges(rows(), at(body()[0], 0), at(body()[3], 1));
    ranges.splice(1, 1);
    const result = await request({ kind: 'replace-paragraph-ranges', ranges, text: '' });
    assert.equal(result.status, 'rejected-unapplied');
    assert(before.equals(await save()));
  });

  test(`${format}: Backspace after a table joins its paragraph, then takes the table`, async (t) => {
    const { rows, body, edit, splice, save, settle } = await open(t, name('table'));
    const [host, next] = body(),
      before = await save();
    await edit({
      kind: 'merge',
      section: 0,
      paragraph: host.paragraph,
      ...(Number.isInteger(host.nextMergeParagraph) ? { rightParagraph: next.paragraph } : {}),
    });
    assert.equal(body().length, 1);
    assert.equal(objects(body()[0].text), objects(host.text));
    await settle(before);
    const joined = await save(),
      row = body()[0],
      result = await splice(row, row.text.length - 1, row.text.length, '');
    assert.equal(result.status, 'committed-with-snapshot', String(result.error));
    assert.equal(rows().length, 1, 'the cells went with their table');
    assert.equal(objects(rows()[0].text), objects(host.text) - 1);
    await settle(joined);
  });

  test(`${format}: pasting over a selected object replaces it`, async (t) => {
    const { editor, state, body, splice, save, settle } = await open(t, name('footnote-endnote'));
    const before = await save(),
      { section, paragraph, text } = body()[0],
      startUnit = text.lastIndexOf('\ufffc');
    await editor.setSelection(
      core.createParagraphSelection(state(), {
        section,
        paragraph,
        startUnit,
        endUnit: startUnit + 1,
      }),
    );
    const selected = core.getSelectionClipboard(state());
    assert.equal(selected.copyReason, 'ClipboardObjectSelectionUnsupported');
    assert.equal(selected.editReason, 'ClipboardObjectSelectionUnsupported');
    assert.equal(selected.replaceReason, null);
    const result = await splice(body()[0], startUnit, startUnit + 1, '붙임');
    assert.equal(result.status, 'committed-with-snapshot', String(result.error));
    assert.equal(body()[0].text, `${text.slice(0, startUnit)}붙임${text.slice(startUnit + 1)}`);
    await settle(before);
  });
}

test('hwp5: the number of a note stays', async (t) => {
  const { rows, splice, save } = await open(t, 'footnote-endnote.hwp'),
    before = await save(),
    row = rows().find((entry) => /foot/i.test(paragraphSelectionOwner(entry) ?? '')),
    unit = row.text.indexOf('\ufffc');
  assert(unit >= 0);
  const result = await splice(row, unit, unit + 1, '');
  assert.equal(result.status, 'rejected-unapplied');
  assert.equal(result.error, 'ProtectedAnchorRange');
  assert.equal(replacementRefusal(result.error), '각주 번호와 설정 표식은 지울 수 없습니다.');
  assert(before.equals(await save()));
});

test('one end of a link is refused with a reason and changes nothing', async (t) => {
  const { body, splice, save } = await open(t, 'hyperlink.hwp');
  const before = await save(),
    row = body().find((row) => row.text.includes('«')),
    unit = row.text.indexOf('«');
  const result = await splice(row, unit, unit + 2, '');
  assert.equal(result.status, 'rejected-unapplied');
  assert.match(
    replacementRefusal(String(result.error).replace(/^\w*Error: /, '')) ?? '',
    /한쪽 끝만/,
  );
  assert(before.equals(await save()));
});
