import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { INSERT_TABLE_COMMAND } from '../packages/core/src/commands/commands.ts';
import { getTableInsertAvailability } from '../packages/core/src/commands/table-insert.ts';
import { DELETE_CREATED_TABLE_COMMAND } from '../packages/core/src/commands/created-table-delete.ts';
import { createEditor } from '../packages/core/src/editor/create-editor.ts';
import { createReaderRuntimeFactory } from '../packages/core/src/runtime.ts';
import { createWasmModuleLoader } from '../packages/core/src/wasm-module-loader.ts';

const bytes = await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const loadWasmModule = createWasmModuleLoader({ fetch: async () => new Response(bytes) });

for (const format of ['hwp5', 'hwpx']) {
  test(`${format} saves and restores a table deleted before its first reopen`, async () => {
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ loadWasmModule }) });
    const save = async () =>
      (await editor.save(format === 'hwp5' ? { allowStaleLayout: true } : undefined)).bytes;
    try {
      await editor.createDocument({ format });
      const initial = editor.getEditorState();
      const { resources } = getTableInsertAvailability(initial, initial.selection);
      const inserted = await editor.dispatchCommand(INSERT_TABLE_COMMAND, {
        target: initial.selection,
        options: { rows: 2, columns: 2, width: 7200, rowHeight: 1800, resources },
      });
      assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
      const before = await save();
      const state = editor.getEditorState();
      assert.equal(state.content.createdTableDeletionAvailable, true);
      const [{ section, identity, rows, columns }] = state.content.createdTables;
      const surface = editor.acquireInputSurface({
        commitComposition: () => 'unchanged',
        cancelComposition() {},
      });
      try {
        const selection = surface.captureCreatedTableDeletion(
          { section, identity, rows, columns, row: 0, column: 0 },
          () => editor.getEditorState() === state,
        );
        assert.ok(selection);
        const result = await editor.dispatchCommand(DELETE_CREATED_TABLE_COMMAND, { selection });
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        const deleted = editor.getEditorState();
        assert.equal(deleted.nativeHistoryRevision, state.nativeHistoryRevision + 1);
        assert.equal(deleted.content.createdTables?.length ?? 0, 0);
        const after = await save();
        assert.notDeepEqual(after, before);
        await editor.undo();
        assert.deepEqual(await save(), before);
        await editor.redo();
        assert.deepEqual(await save(), after);
        await editor.load(after, { format, editable: true });
        assert.equal(editor.getEditorState().content.tables.length, 0);
      } finally {
        surface.release();
      }
    } finally {
      editor.dispose();
    }
  });
}
