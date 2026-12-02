import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';

test('HWPX generated cell insets are sparse, bound to one history state and saved', async () => {
  const module = await WebAssembly.compile(
    await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
  );
  const source = await readFile('legacy/rust/crates/hwp-core/tests/fixtures/charshape.hwpx');
  const editor = await createHwpxEditor(module);
  try {
    editor.open(source);
    editor.enableHistoryDefault();
    assert.equal(editor.supportsCreatedCellInsets(), true);
    const identity = editor.insertTable(0, 2, 0, {
      rows: 2,
      columns: 2,
      width: 7200,
      rowHeight: 1800,
      resources: { paragraph: 1, character: 1, style: 0, border_fill: 1 },
    });
    const target = { section: 0, identity: String(identity), row: 0, column: 1 };
    const peer = { ...target, column: 0 };
    const before = editor.save();
    const stale = editor.observeCreatedCellInsets(target);
    const capture = editor.observeCreatedCellInsets(target);
    assert.deepEqual(capture.effective, [0, 0, 0, 0]);
    assert.throws(
      () => editor.editCreatedCellInsets({ ...capture }, { mode: 'custom', top: 300 }),
      /StaleCreatedCellInsets/,
    );
    const edited = editor.editCreatedCellInsets(capture, { mode: 'custom', top: 300 });
    assert.equal(edited.application, 'applied');
    assert.deepEqual(editor.observeCreatedCellInsets(target).effective, [0, 0, 300, 0]);
    assert.deepEqual(editor.observeCreatedCellInsets(peer).effective, [0, 0, 0, 0]);
    const saved = editor.save();
    assert.match(
      editor.editCreatedCellInsets(stale, { mode: 'inherit' }).error,
      /StaleMutationEpoch/,
    );
    assert.deepEqual(editor.save(), saved);
    assert.equal(editor.undo(), true);
    assert.deepEqual(editor.save(), before);
    assert.equal(editor.redo(), true);
    assert.deepEqual(editor.save(), saved);
  } finally {
    editor.close();
  }
});

for (const { format, fixture, name } of [
  { format: 'hwp5', name: 'HWP5 new document' },
  {
    format: 'hwp5',
    fixture: new URL('../apps/docs/docs/public/editor/fixtures/charstyle.hwp', import.meta.url),
    name: 'HWP5 5.1.0.1 charstyle',
  },
  { format: 'hwpx', name: 'HWPX new document' },
]) {
  test(`${name}: generated cell inset writes travel through the live Core Reader`, async () => {
    const { createEditor } = await import('../packages/core/src/editor/create-editor.ts');
    const { INSERT_TABLE_COMMAND } = await import('../packages/core/src/commands/commands.ts');
    const { createReaderRuntimeFactory } = await import('../packages/core/src/runtime.ts');
    const { getTableInsertAvailability } =
      await import('../packages/core/src/commands/table-insert.ts');
    const wasmModule = await WebAssembly.compile(
      await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
    );
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    try {
      if (fixture) {
        const { createParagraphSelection } =
          await import('../packages/core/src/state/paragraph-selection.ts');
        const bytes = await readFile(fixture);
        await editor.load(bytes, { format, editable: true });
        await editor.setSelection(
          createParagraphSelection(editor.getEditorState(), {
            section: 0,
            paragraph: 0,
            startUnit: 0,
            endUnit: 0,
          }),
        );
      } else await editor.createDocument({ format });
      const save = async () =>
        (await editor.save(format === 'hwp5' ? { allowStaleLayout: true } : undefined)).bytes;
      const initial = editor.getEditorState();
      const { resources } = getTableInsertAvailability(initial, initial.selection);
      const inserted = await editor.dispatchCommand(INSERT_TABLE_COMMAND, {
        target: initial.selection,
        options: { rows: 2, columns: 2, width: 7200, rowHeight: 1800, resources },
      });
      assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
      const before = await save();
      const state = editor.getEditorState();
      assert.equal(state.content.createdCellInsetsAvailable, true);
      const [table] = state.content.createdTables;
      const query = async (column) => {
        const current = editor.getEditorState();
        const reply = await editor.readResource(
          {
            kind: 'created-cell-insets',
            target: { section: table.section, identity: table.identity, row: 0, column },
          },
          { token: current.token },
        );
        assert.ifError(reply.error);
        return reply;
      };
      const observed = await query(1);
      assert.deepEqual(observed.capture.effective, [0, 0, 0, 0]);
      const result = await editor.requestExperimental(
        {
          kind: 'created-cell-insets-apply',
          key: observed.key,
          patch: { mode: 'custom', left: 600 },
        },
        { mutation: true, token: editor.getEditorState().token },
      );
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      assert.deepEqual((await query(1)).capture.effective, [600, 0, 0, 0]);
      assert.deepEqual((await query(0)).capture.effective, [0, 0, 0, 0]);
      const displayed = editor.getEditorState().content.createdTables[0].cells;
      assert.deepEqual(
        displayed.find(({ row, column }) => row === 0 && column === 1).createdCellInsets.effective,
        [600, 0, 0, 0],
      );
      assert.deepEqual(
        displayed.find(({ row, column }) => row === 0 && column === 0).createdCellInsets.effective,
        [0, 0, 0, 0],
      );
      const saved = await save();
      await editor.undo();
      assert.deepEqual(await save(), before);
      await editor.redo();
      assert.deepEqual(await save(), saved);
    } finally {
      editor.dispose();
    }
  });
}
