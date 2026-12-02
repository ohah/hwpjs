import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWPX_TABLE_DELETE_ABI } from '../../js/abi-schema.mjs';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

const bytes = await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm');
const module = await WebAssembly.compile(bytes);
const source = Uint8Array.from(
  await readFile(
    new URL(
      '../../apps/docs/docs/public/editor/fixtures/hwpx-table-insert-default-border.hwpx',
      import.meta.url,
    ),
  ),
);

test('HWPX original table deletion saves and round-trips exact history', async () => {
  const editor = await createHwpxEditor(module);
  try {
    editor.open(source);
    editor.enableHistoryDefault();
    assert.equal(editor.supportsHwpxTableDeletionAbi(), true);
    const [cell] = editor.tableBindings(0);
    assert.ok(cell);
    const before = editor.save();
    assert.deepEqual(before, source);
    const revision = editor.historyRevision();
    assert.throws(() => editor.deleteHwpxTable(0, cell.tableNode + 1));
    assert.deepEqual(editor.save(), before);
    const result = editor.deleteHwpxTable(0, cell.tableNode);
    assert.equal(result.application, 'applied', result.error);
    assert.equal(editor.historyRevision(), revision + 1);
    assert.equal(editor.tableBindings(0).length, 0);
    const after = editor.save();
    assert.notDeepEqual(after, before);
    assert.equal(editor.undo(), true);
    assert.deepEqual(editor.save(), before);
    assert.equal(editor.redo(), true);
    assert.deepEqual(editor.save(), after);
    const reopened = await createHwpxEditor(module);
    try {
      reopened.open(after);
      assert.equal(reopened.tableBindings(0).length, 0);
      assert.deepEqual(reopened.save(), after);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});

test('HWPX original table deletion uses a lease scoped to a single open', async () => {
  const editor = await createHwpxEditor(module);
  let tableNode;
  try {
    editor.open(source);
    tableNode = editor.tableBindings(0)[0].tableNode;
  } finally {
    editor.close();
  }
  const { exports: wasm } = await WebAssembly.instantiate(module);
  const memory = createMemory(wasm);
  for (const [name, signature] of Object.entries(HWPX_TABLE_DELETE_ABI))
    assert.equal(wasm[name].length, signature.params.length);
  const open = () => {
    assert.equal(memory.withBytes(source, wasm.hwpx_edit_open), 1);
    assert.equal(
      memory.withBytes(new TextEncoder().encode('{}'), wasm.hwpx_edit_history_enable_options),
      1,
    );
  };
  try {
    open();
    assert.equal(wasm.hwpx_edit_table_delete_capture(0, tableNode), 1);
    const lease = memory.copy(wasm.hwpx_edit_output_ptr(), wasm.hwpx_edit_output_len());
    wasm.hwpx_edit_output_free();
    wasm.hwpx_edit_close();
    open();
    assert.equal(memory.withBytes(lease, wasm.hwpx_edit_delete_table), 0);
    assert.match(memory.error().message, /StaleTableDeleteCapture/u);
  } finally {
    wasm.hwpx_edit_close();
  }
});

test('HWPX Reader deletes the current original-cell table through the shared command', async () => {
  const { createEditor } = await import('../../packages/core/src/editor/create-editor.ts');
  const { createReaderRuntimeFactory } = await import('../../packages/core/src/runtime.ts');
  const { createWasmModuleLoader } = await import('../../packages/core/src/wasm-module-loader.ts');
  const { createParagraphSelection } =
    await import('../../packages/core/src/state/paragraph-selection.ts');
  const { DELETE_ORIGINAL_TABLE_COMMAND } =
    await import('../../packages/core/src/commands/hwp5-table-delete.ts');
  const loadWasmModule = createWasmModuleLoader({ fetch: async () => new Response(bytes) });
  const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ loadWasmModule }) });
  try {
    await editor.load(source, { format: 'hwpx', editable: true });
    const ready = editor.getEditorState();
    assert.equal(ready.content.originalTableDeletionAvailable, true);
    const cell = ready.content.paragraphs.find((row) => row.tableCell);
    assert.ok(cell);
    const { section, paragraph, tableCell } = cell;
    const { tableNode, listNode } = tableCell;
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
        { section, paragraph, tableNode, listNode },
        () => editor.getEditorState() === active,
      );
      assert.ok(selection);
      const result = await editor.dispatchCommand(DELETE_ORIGINAL_TABLE_COMMAND, { selection });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      const current = editor.getEditorState();
      assert.equal(current.nativeHistoryRevision, active.nativeHistoryRevision + 1);
      assert.equal(current.content.tables.length, 0);
      assert.equal(current.content.chartTargets.length, ready.content.chartTargets.length);
    } finally {
      surface.release();
    }
  } finally {
    editor.dispose();
  }
});
