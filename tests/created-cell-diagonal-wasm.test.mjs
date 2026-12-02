import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createEditor } from '../packages/core/src/editor/create-editor.ts';
import {
  EDIT_CREATED_CELL_PROPERTIES_COMMAND,
  INSERT_TABLE_COMMAND,
} from '../packages/core/src/commands/commands.ts';
import { getTableInsertAvailability } from '../packages/core/src/commands/table-insert.ts';
import { createReaderRuntimeFactory } from '../packages/core/src/runtime.ts';
import { createdCellAppearancePlan } from '../web/preview/created-cell-appearance-plan.mjs';

const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);

for (const format of ['hwp5', 'hwpx']) {
  for (const defaultGrid of [false, true]) {
    test(`${format} generated diagonal with default grid ${defaultGrid} through Core and Native`, async () => {
      const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
      const save = async () =>
        (await editor.save(format === 'hwp5' ? { allowStaleLayout: true } : undefined)).bytes;
      const cell = (column) =>
        editor
          .getEditorState()
          .content.createdTables[0].cells.find((c) => c.row === 0 && c.column === column);
      try {
        await editor.createDocument({ format });
        const initial = editor.getEditorState();
        const { resources } = getTableInsertAvailability(initial, initial.selection);
        const inserted = await editor.dispatchCommand(INSERT_TABLE_COMMAND, {
          target: initial.selection,
          options: { rows: 2, columns: 2, width: 7200, rowHeight: 1800, resources, defaultGrid },
        });
        assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
        const state = editor.getEditorState();
        assert.equal(state.capabilities.createdCellDiagonalAvailable, true);
        assert.equal(state.content.createdCellDiagonalAvailable, true);
        const [{ section, identity }] = state.content.createdTables;
        const { width, height } = cell(1);
        const before = await save();
        const originalPeer = cell(0).createdCellAppearance;
        const apply = (diagonal) =>
          editor.dispatchCommand(EDIT_CREATED_CELL_PROPERTIES_COMMAND, {
            section,
            identity,
            row: 0,
            column: 1,
            expected: { width, height },
            appearance: { diagonal },
          });
        const activated = await apply({
          directions: 'cross',
          style: 'SOLID',
          width: 20,
          color: 0x123456,
        });
        assert.equal(activated.status, 'committed-with-snapshot', activated.error);
        const actual = cell(1).createdCellAppearance;
        assert.equal(actual.value.diagonal.directions, 'cross');
        const { style, width_hundredth_mm, color } = actual.value.diagonal.stroke;
        assert.deepEqual([style, width_hundredth_mm, color], ['SOLID', 20, 0x123456]);
        assert.notEqual(createdCellAppearancePlan(actual).state, 'unavailable');
        assert.deepEqual(cell(0).createdCellAppearance, originalPeer);
        const edited = await save();
        assert.notDeepEqual(edited, before);
        await editor.undo();
        assert.deepEqual(await save(), before);
        await editor.redo();
        assert.deepEqual(await save(), edited);
        const inherited = await apply({ directions: 'none' });
        assert.equal(inherited.status, 'committed-with-snapshot', inherited.error);
        assert.equal(cell(1).createdCellAppearance.value.diagonal.directions, 'none');
        assert.equal(cell(1).createdCellAppearance.value.diagonal.stroke.color, 0x123456);
        await editor.undo();
        assert.deepEqual(await save(), edited);
        for (const directions of ['rising', 'falling']) {
          const changed = await apply({ directions });
          assert.equal(changed.status, 'committed-with-snapshot', changed.error);
          assert.equal(cell(1).createdCellAppearance.value.diagonal.directions, directions);
          assert.equal(cell(1).createdCellAppearance.value.diagonal.stroke.color, 0x123456);
        }
      } finally {
        editor.dispose();
      }
    });
  }
}
