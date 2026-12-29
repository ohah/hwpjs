import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWP5_TABLE_DELETE_ABI } from '../../js/abi-schema.mjs';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

const binary = await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const module = await WebAssembly.compile(binary);
const source = await readFile(
  new URL(
    '../../apps/docs/docs/public/editor/fixtures/hwp5-table-insert-default-border.hwp',
    import.meta.url,
  ),
);

// In this fixture the two extra page borders now precede the table.
const tableNode = 12;

test('HWP5 live table deletion persists through save, undo, redo and original reopen', async () => {
  const editor = await createExperimentalHwp5Editor(module, source);
  const save = () => Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
  try {
    assert.equal(editor.supportsHwp5TableDeletionAbi(), true);
    editor.enableHistoryV2();
    const [cell] = editor.tableBindings(0);
    assert.equal(cell.tableNode, tableNode);
    const before = save();
    const revision = editor.historyRevision();
    assert.throws(() => editor.deleteHwp5Table(0, cell.tableNode + 1));
    assert.deepEqual(save(), before);
    assert.equal(editor.historyRevision(), revision);
    const result = editor.deleteHwp5Table(0, cell.tableNode);
    assert.equal(result.application, 'applied', result.error);
    assert.equal(editor.historyRevision(), revision + 1);
    assert.equal(editor.tableBindings(0).length, 0);
    const after = save();
    assert.notDeepEqual(after, before);
    assert.equal(editor.undo(), true);
    assert.deepEqual(save(), before);
    assert.equal(editor.redo(), true);
    assert.deepEqual(save(), after);
    const reopened = await createExperimentalHwp5Editor(module, after);
    try {
      assert.equal(reopened.tableBindings(0).length, 0);
      assert.deepEqual(Buffer.from(reopened.save().bytes), after);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});

test('HWP5 live table deletion rejects a lease after reopen', async () => {
  const { exports: wasm } = await WebAssembly.instantiate(module);
  const memory = createMemory(wasm);
  for (const [name, signature] of Object.entries(HWP5_TABLE_DELETE_ABI)) {
    assert.equal(wasm[name].length, signature.params.length);
  }
  const open = () => {
    assert.equal(memory.withBytes(source, wasm.hwp5_edit_open), 1);
    assert.equal(
      memory.withBytes(new TextEncoder().encode('{}'), wasm.hwp5_edit_history_enable_options),
      1,
    );
  };
  try {
    open();
    assert.equal(wasm.hwp5_edit_table_delete_capture(0, tableNode), 1);
    const lease = memory.copy(wasm.hwp5_edit_output_ptr(), wasm.hwp5_edit_output_len());
    wasm.hwp5_edit_output_free();
    wasm.hwp5_edit_close();
    open();
    assert.equal(memory.withBytes(lease, wasm.hwp5_edit_delete_table), 0);
    assert.match(memory.error().message, /StaleTableDeleteCapture/u);
  } finally {
    wasm.hwp5_edit_close();
  }
});

test('HWP5 Reader opens before history initialization and then deletes the selected table', async () => {
  const { createEditor } = await import('../../packages/core/src/editor/create-editor.ts');
  const { createReaderRuntimeFactory } = await import('../../packages/core/src/runtime.ts');
  const { createWasmModuleLoader } = await import('../../packages/core/src/wasm-module-loader.ts');
  const { createParagraphSelection } =
    await import('../../packages/core/src/state/paragraph-selection.ts');
  const { DELETE_HWP5_TABLE_COMMAND } =
    await import('../../packages/core/src/commands/hwp5-table-delete.ts');
  const loadWasmModule = createWasmModuleLoader({ fetch: async () => new Response(binary) });
  const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ loadWasmModule }) });
  try {
    await editor.load(source, { format: 'hwp5', editable: true });
    const ready = editor.getEditorState();
    assert.equal(ready.content.hwp5TableDeletionAvailable, true);
    const cell = ready.content.paragraphs.find((row) => row.tableCell?.tableNode === tableNode);
    assert.ok(cell);
    const { section, paragraph } = cell;
    await editor.setSelection(
      createParagraphSelection(ready, { section, paragraph, startUnit: 0 }),
    );
    const surface = editor.acquireInputSurface({
      commitComposition: () => 'unchanged',
      cancelComposition() {},
    });
    try {
      const active = editor.getEditorState();
      const selection = surface.captureOriginalCellProperties(
        { section, paragraph, tableNode, listNode: cell.tableCell.listNode },
        () => editor.getEditorState() === active,
      );
      assert.ok(selection);
      const result = await editor.dispatchCommand(DELETE_HWP5_TABLE_COMMAND, { selection });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      const current = editor.getEditorState();
      assert.equal(current.nativeHistoryRevision, active.nativeHistoryRevision + 1);
      assert.ok(current.content.tables.every((table) => table.tableNode !== tableNode));
    } finally {
      surface.release();
    }
  } finally {
    editor.dispose();
  }
});
