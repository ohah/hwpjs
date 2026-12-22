import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createWasmModuleLoader,
  createReaderRuntimeFactory,
} from '../../packages/hwpjs/dist/runtime.js';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createHwp5Reader } from '../../js/hwp5.mjs';
import { queryHwp5WindowContent } from '../../web/preview/hwp5-window-query-content.mjs';
import {
  splitUnits,
  tokens,
  verifyObjectJoin,
  verifyObjectSplit,
} from './style-preservation/object-paragraph-oracle.mjs';

const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();
const fixture = (name) =>
  readFile(new URL(`../../apps/docs/docs/public/editor/fixtures/${name}.hwp`, import.meta.url));

async function openNative(t, bytes) {
  const editor = await createExperimentalHwp5Editor(wasmModule, bytes);
  t.after(() => editor.close());
  editor.enableHistory();
  const save = () => Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
  return { editor, save, base: save() };
}

const controls = (text) => tokens(Buffer.from(text, 'utf16le')).filter((row) => row.units === 8);

// Tables and pictures, notes and numbers, a header, closed links.
for (const [name, least] of [
  ['noori', 20],
  ['footnote-endnote', 5],
  ['headerfooter', 1],
  ['hyperlink', 3],
  ['software', 15],
])
  test(`${name}: a paragraph with objects is split and joined without touching other records`, async (t) => {
    const { editor, save, base } = await openNative(t, await fixture(name));
    let done = 0;
    for (let paragraph = 0; paragraph < editor.paragraphCount(0); paragraph++) {
      if (!controls(editor.text(0, paragraph)).length) continue;
      const all = splitUnits(base, 0, paragraph);
      for (const atUnit of new Set([all[0], all[all.length >> 1], all.at(-1)])) {
        try {
          editor.splitParagraph({ section: 0, paragraph, atUnit });
        } catch (error) {
          assert.equal(error.message, 'UnsupportedCrossParagraphField');
          assert(save().equals(base));
          continue;
        }
        const divided = save(),
          right = verifyObjectSplit(base, divided, 0, paragraph, atUnit);
        editor.mergeParagraph({ section: 0, paragraph });
        const joined = save();
        verifyObjectJoin(divided, joined, 0, paragraph, right);
        assert(editor.undo() && save().equals(divided));
        assert(editor.undo() && save().equals(base));
        assert(editor.redo() && save().equals(divided));
        assert(editor.redo() && save().equals(joined));
        editor.undo();
        editor.undo();
        done++;
      }
    }
    assert(done >= least, `${done} splits`);
  });

test('a link keeps its text and section settings stay in the first paragraph', async (t) => {
  const { editor, save, base } = await openNative(t, await fixture('hyperlink'));
  const rows = tokens(Buffer.from(editor.text(0, 0), 'utf16le')),
    start = rows.find((row) => row.code === 3);
  for (const [atUnit, message] of [
    [0, 'UnsupportedSectionAnchorRelocation'],
    [8, 'UnsupportedColumnAnchorRelocation'],
    [start.unit + 9, 'UnsupportedCrossParagraphField'],
    [start.unit + 3, 'SplitControlToken'],
  ]) {
    assert.throws(() => editor.splitParagraph({ section: 0, paragraph: 0, atUnit }), { message });
    assert(save().equals(base));
  }
});

async function open(t, name) {
  const editor = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  t.after(() => editor.dispose());
  const load = (bytes) => editor.load(Uint8Array.from(bytes), { format: 'hwp5', editable: true });
  await load(await fixture(name));
  const state = () => editor.getEditorState();
  const rows = () => state().content.paragraphs;
  const request = async (message) => {
    const result = await editor.requestExperimental(message, {
      mutation: true,
      token: state().token,
    });
    assert.equal(result.status, 'committed-with-snapshot', String(result.error));
    return result.reply;
  };
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  return { editor, state, rows, request, save, load };
}

test('the reply names the paragraph after the cells and Backspace returns to it', async (t) => {
  const { rows, request, save } = await open(t, 'noori');
  const base = await save(),
    host = rows().find((row) => row.nextMergeParagraph && row.sourceOffsets.at(-1).source === 8);
  const { section, paragraph } = host,
    next = host.nextMergeParagraph;
  assert.equal(rows()[next].previousMergeParagraph, paragraph);
  const reply = await request({ kind: 'split', section, paragraph, atUnit: 8, endUnit: 8 });
  assert.deepEqual({ ...reply.splitTarget }, { section, paragraph: next });
  assert.deepEqual([rows()[paragraph].text, rows()[next].text], ['\ufffc', '']);
  const divided = await save();
  assert.equal(verifyObjectSplit(base, divided, section, paragraph, 8), next);
  await request({ kind: 'merge', section, paragraph, rightParagraph: next });
  verifyObjectJoin(divided, await save(), section, paragraph, next);
  // Enter before the table leaves an empty paragraph above it.
  const above = await request({ kind: 'split', section, paragraph, atUnit: 0, endUnit: 0 });
  assert.deepEqual({ ...above.splitTarget }, { section, paragraph: paragraph + 1 });
  assert.deepEqual([rows()[paragraph].text, rows()[paragraph + 1].text], ['', '\ufffc']);
});

test('unsaved text, a cell color and a new table stay with their paragraphs', async (t) => {
  const { editor, state, rows, request, save, load } = await open(t, 'noori');
  const host = rows().find(
      (row) => row.nextMergeParagraph && row.sourceOffsets.at(-1).source === 8,
    ),
    { section, paragraph } = host;
  const table = state().content.tables.find((row) => row.hostParagraph === paragraph),
    cell = table.cells[0];
  const run = async (command, payload) => {
    const result = await editor.dispatchCommand(command, payload);
    assert.equal(result.status, 'committed-with-snapshot', String(result.error));
  };
  const at = (paragraph, startUnit) =>
    editor.setSelection(core.createParagraphSelection(state(), { section, paragraph, startUnit }));
  const splice = async (paragraph, text) => {
    await at(paragraph, 0);
    await run(core.SPLICE_TEXT_COMMAND, { target: state().selection, text });
  };
  await splice(host.nextMergeParagraph, '뒤 문단 ');
  await splice(paragraph, '앞');
  await request({
    kind: 'cell-styles',
    borders: [],
    fills: [
      {
        section,
        tableNode: table.tableNode,
        listNode: cell.listNode,
        fill: { kind: 'solid', color: 0xffee88 },
      },
    ],
  });
  await at(host.nextMergeParagraph, 5);
  const { resources } = core.getTableInsertAvailability(state(), state().selection);
  await run(core.INSERT_TABLE_COMMAND, {
    target: state().selection,
    options: { rows: 2, columns: 2, width: 12000, rowHeight: 1500, resources },
  });
  const base = await save(),
    texts = () => rows().map((row) => row.text),
    before = texts();
  const reply = await request({ kind: 'split', section, paragraph, atUnit: 1, endUnit: 1 });
  assert.deepEqual({ ...reply.splitTarget }, { section, paragraph: paragraph + 1 });
  assert.deepEqual(texts().slice(paragraph, paragraph + 2), ['앞', '\ufffc']);
  const divided = await save();
  verifyObjectSplit(base, divided, section, paragraph, 1);
  await request({ kind: 'merge', section, paragraph });
  assert.deepEqual(texts(), before);
  await editor.undo();
  assert(divided.equals(await save()));
  await editor.undo();
  assert(base.equals(await save()));
  await load(divided);
  assert.deepEqual(texts().slice(paragraph, paragraph + 2), ['앞', '\ufffc']);
});

test('a window of a long document names the same neighbours as the whole document', async (t) => {
  const bytes = await fixture('noori'),
    { rows } = await open(t, 'noori'),
    { editor } = await openNative(t, bytes),
    reader = await createHwp5Reader(wasm);
  t.after(() => reader.close());
  const preview = reader.readText(bytes),
    keys = ['nextMergeParagraph', 'previousMergeParagraph'];
  let named = 0;
  for (let offset = 0; offset < rows().length; offset += 9)
    for (const row of queryHwp5WindowContent(editor, preview, {
      offset,
      count: Math.min(9, rows().length - offset),
    }).paragraphs) {
      const whole = rows()[row.paragraph];
      assert.deepEqual(
        keys.map((key) => row[key]),
        keys.map((key) => whole[key]),
      );
      named += keys.filter((key) => row[key] !== undefined).length;
    }
  assert(named >= 6, String(named));
});
