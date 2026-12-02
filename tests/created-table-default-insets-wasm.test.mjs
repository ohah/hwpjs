import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../js/hwp5-editor.mjs';
import { createHwpxEditor } from '../js/hwpx-editor.mjs';
import { createMemory } from '../js/wasm-memory.mjs';
import { INSERT_TABLE_COMMAND } from '../packages/core/src/commands/commands.ts';
import { getTableInsertAvailability } from '../packages/core/src/commands/table-insert.ts';
import { createEditor } from '../packages/core/src/editor/create-editor.ts';
import { createParagraphSelection } from '../packages/core/src/state/paragraph-selection.ts';
import { createReaderRuntimeFactory } from '../packages/core/src/runtime.ts';

const encoder = new TextEncoder();
const decoder = new TextDecoder();
const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);

for (const [format, fixture] of [
  ['hwp5', null],
  ['hwp5', new URL('../apps/docs/docs/public/editor/fixtures/charstyle.hwp', import.meta.url)],
  ['hwpx', null],
]) {
  test(`${format}${fixture ? ' 5.1.0.1' : ''} generated table defaults use an exact, single-use Native lease`, async (t) => {
    const prefix = `${format}_edit`;
    const captureName = `${prefix}_created_table_default_insets`;
    const applyName = `${prefix}_set_created_table_default_insets`;
    const instances = new Set();
    const instantiate = WebAssembly.instantiate;
    t.mock.method(WebAssembly, 'instantiate', async (...args) => {
      const instance = await instantiate(...args);
      if (instance.exports?.[captureName]) instances.add(instance.exports);
      return instance;
    });
    const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    try {
      if (fixture) {
        await editor.load(await readFile(fixture), { format, editable: true });
        await editor.setSelection(
          createParagraphSelection(editor.getEditorState(), {
            section: 0,
            paragraph: 0,
            startUnit: 0,
            endUnit: 0,
          }),
        );
      } else await editor.createDocument({ format });
      const initial = editor.getEditorState();
      const { resources } = getTableInsertAvailability(initial, initial.selection);
      const inserted = await editor.dispatchCommand(INSERT_TABLE_COMMAND, {
        target: initial.selection,
        options: { rows: 2, columns: 2, width: 7200, rowHeight: 1800, resources },
      });
      assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
      const state = editor.getEditorState();
      const [table] = state.content.createdTables;
      const target = { section: table.section, identity: table.identity };
      const live = [...instances].filter((exports) => exports[`${captureName}_version`]() === 1);
      assert.equal(live.length, 1);
      const [wasm] = live;
      const memory = createMemory(wasm);
      const send = (name, data) =>
        memory.withBytes(encoder.encode(JSON.stringify(data)), (ptr, len) => wasm[name](ptr, len));
      function output() {
        try {
          return memory.copy(wasm[`${prefix}_output_ptr`](), wasm[`${prefix}_output_len`]());
        } finally {
          wasm[`${prefix}_output_free`]();
        }
      }
      function capture() {
        const status = send(captureName, target);
        assert.equal(status, 1, status === 0 ? memory.error().message : undefined);
        return JSON.parse(decoder.decode(output()));
      }
      function save() {
        const status = format === 'hwp5' ? wasm.hwp5_edit_save(1) : wasm.hwpx_edit_save();
        assert.equal(status, 1, status === 0 ? memory.error().message : undefined);
        return output();
      }
      const apply = (lease, patch) => send(applyName, { schemaVersion: 1, lease, patch });

      assert.equal(wasm[`${captureName}_version`](), 1);
      assert.equal(send(captureName, { ...target, identity: Number(target.identity) }), 0);
      const original = save();
      const obsolete = capture();
      const before = capture();
      assert.deepEqual(
        { ...before, lease: undefined },
        {
          schemaVersion: 1,
          format,
          ...target,
          rows: 2,
          columns: 2,
          margins: [0, 0, 0, 0],
          lease: undefined,
          historyRevision: state.nativeHistoryRevision,
          readOnly: false,
        },
      );
      assert.equal(apply(obsolete.lease, [200, null, null, null]), 0);
      assert.match(memory.error().message, /StaleCreatedTableDefaultInsetsLease/);
      const applied = apply(before.lease, [200, null, 100, null]);
      assert.equal(applied, 1, applied === 0 ? memory.error().message : undefined);
      assert.equal(apply(before.lease, [300, null, null, null]), 0);
      const after = capture();
      assert.deepEqual(after.margins, [200, 0, 100, 0]);
      assert.equal(after.historyRevision, before.historyRevision + 1);
      assert.equal(apply(after.lease, [200, null, null, null]), 2);
      assert.equal(capture().historyRevision, after.historyRevision);
      const changed = save();
      assert.notDeepEqual(changed, original);
      assert.equal(wasm[`${prefix}_undo`](), 1);
      assert.deepEqual(save(), original);
      assert.equal(wasm[`${prefix}_redo`](), 1);
      assert.deepEqual(save(), changed);

      const reopened =
        format === 'hwp5'
          ? await createExperimentalHwp5Editor(wasmModule, changed)
          : await createHwpxEditor(wasmModule);
      try {
        if (format === 'hwpx') reopened.open(changed);
        reopened.enableHistoryDefault();
        const cell = reopened.tableBindings(0).find(({ row, column }) => row === 0 && column === 0);
        assert.ok(cell);
        const persisted = reopened.originalTableDefaultInsets({
          section: 0,
          paragraph: format === 'hwpx' ? cell.paragraph - 1 : cell.paragraph,
          tableNode: cell.tableNode,
          rows: cell.rows,
          columns: cell.columns,
        });
        assert.deepEqual(persisted.margins, [200, 0, 100, 0]);
      } finally {
        reopened.close();
      }
    } finally {
      await editor.dispose();
    }
  });
}
