import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  createParagraphSelection,
  INSERT_TABLE_COMMAND,
  MERGE_SOURCE_TABLE_CELLS_COMMAND,
  REDO_COMMAND,
  SPLICE_TEXT_COMMAND,
  UNDO_COMMAND,
} from '../../packages/core/src/index.ts';
import { createReaderRuntimeFactory } from '../../packages/core/src/runtime.ts';
import { insertTable } from '../../web/preview/source-table-insert-command.mjs';

const wasmModule = await WebAssembly.compile(readFileSync(process.env.HWPJS_TEST_WASM));
const fixtures = new URL('../../apps/docs/docs/public/editor/fixtures/', import.meta.url);

async function open(format, bytes) {
  const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
  await editor.load(Uint8Array.from(bytes), { format, editable: true });
  const state = () => editor.getEditorState();
  const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
  const history = (command) => editor.dispatchCommand(command, { token: state().token });
  async function insert(options) {
    const row = state().content.paragraphs.find(
      (item) =>
        !item.tableCell && item.text && item.selectionOwner === `section:${item.section}:body`,
    );
    await editor.setSelection(
      createParagraphSelection(state(), {
        section: row.section,
        paragraph: row.paragraph,
        startUnit: row.text.length,
      }),
    );
    const resources = Object.fromEntries(
      Object.entries(state().content.tableCreationResources).map(([key, ids]) => [key, ids[0]]),
    );
    const result = await editor.dispatchCommand(INSERT_TABLE_COMMAND, {
      target: state().selection,
      options: {
        rows: 2,
        columns: 2,
        width: 20000,
        rowHeight: 1800,
        resources,
        defaultGrid: true,
        ...options,
      },
    });
    assert.equal(result.status, 'committed-with-snapshot', result.error);
    return result.reply;
  }
  return { editor, state, save, history, insert };
}

for (const format of ['hwp5', 'hwpx']) {
  const name = format === 'hwp5' ? 'charshape.hwp' : 'charshape.hwpx';
  const bytes = readFileSync(new URL(name, fixtures));

  test(`${format} a source table joins the document at once and keeps the saved bytes`, async () => {
    const pending = await open(format, bytes);
    const source = await open(format, bytes);
    try {
      const original = await source.save();
      assert.equal((await pending.insert({})).table, undefined);
      const { table, identity } = await source.insert({ sourceTable: true });
      assert.equal(identity, undefined);
      const inserted = await source.save();
      assert.deepEqual(inserted, await pending.save());

      const { content, selection } = source.state();
      const shown = content.tables.find(
        (item) => item.section === table.section && item.tableNode === table.node,
      );
      assert.deepEqual([shown.rows, shown.columns, shown.cells.length], [2, 2, 4]);
      assert.equal(shown.createdTable, undefined);
      assert.deepEqual(
        [selection.section, selection.paragraph, selection.startUnit, selection.endUnit],
        [table.section, table.paragraph, 0, 0],
      );
      assert.equal(shown.cells[0].paragraphs[0], table.paragraph);

      // Commands that a pending table refuses work without a save in between.
      const typed = await source.editor.dispatchCommand(SPLICE_TEXT_COMMAND, {
        target: selection,
        text: '첫 셀',
      });
      assert.equal(typed.status, 'committed-with-snapshot', typed.error);
      const lease = source.editor.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      const current = source.state().content.tables.find((item) => item.tableNode === table.node);
      const target = lease.captureSourceTableCellMerge(
        {
          section: current.section,
          tableNode: current.tableNode,
          rows: current.rows,
          columns: current.columns,
          cells: current.cells
            .filter((cell) => cell.row === 0)
            .map(({ listNode, row, column, paragraphs }) => ({
              listNode,
              row,
              column,
              paragraphs,
            })),
        },
        () => true,
      );
      const merged = await source.editor.dispatchCommand(MERGE_SOURCE_TABLE_CELLS_COMMAND, target);
      assert.equal(merged.status, 'committed-with-snapshot', merged.error);
      lease.release();
      const last = await source.save();

      for (let step = 0; step < 2; step++) await source.history(UNDO_COMMAND);
      assert.deepEqual(await source.save(), inserted);
      await source.history(UNDO_COMMAND);
      assert.deepEqual(await source.save(), original);
      for (let step = 0; step < 3; step++) await source.history(REDO_COMMAND);
      assert.deepEqual(await source.save(), last);
    } finally {
      await pending.editor.dispose();
      await source.editor.dispose();
    }
  });

  test(`${format} an unsaved pending table keeps the next table pending`, async () => {
    const document = await open(format, bytes);
    try {
      const first = await document.insert({});
      const second = await document.insert({ sourceTable: true });
      assert.equal(second.table, undefined);
      assert.notEqual(second.identity, first.identity);
    } finally {
      await document.editor.dispose();
    }
  });
}

test('an engine without the source insertion still inserts a pending table', () => {
  const calls = [];
  const editor = { insertTable: (...args) => (calls.push(args), '7') };
  const message = { section: 0, paragraph: 3, unit: 2, options: { sourceTable: true } };
  assert.deepEqual(insertTable(editor, 'hwpx', message), { identity: '7' });
  assert.deepEqual(calls, [[0, 4, 2, message.options]]);
});
