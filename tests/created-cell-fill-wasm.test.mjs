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
import { tableBorderPaintIndex } from '../web/preview/table-border-plan.mjs';

const wasmModule = await WebAssembly.compile(
  await readFile(process.env.HWPJS_TEST_WASM ?? 'zig-out/bin/hwpjs.wasm'),
);
const runtimeFactory = createReaderRuntimeFactory({ wasmModule });

const fills = [
  { kind: 'hatch', style: 'SLASH', face: 0x123456, hatch: 0x873421 },
  {
    kind: 'linear',
    colors: [0x123456, 0xc478af],
    angle: 90,
    centerX: 0,
    centerY: 0,
    step: 20,
    stepCenter: 50,
  },
];

for (const format of ['hwp5', 'hwpx'])
  for (const requestedFill of fills) {
    test(`${format} generated ${requestedFill.kind} paints only the selected cell after fresh reopen`, async () => {
      const editor = createEditor({ runtimeFactory });
      const reopened = createEditor({ runtimeFactory });
      try {
        await editor.createDocument({ format });
        const initial = editor.getEditorState();
        const { resources } = getTableInsertAvailability(initial, initial.selection);
        const inserted = await editor.dispatchCommand(INSERT_TABLE_COMMAND, {
          target: initial.selection,
          options: {
            rows: 2,
            columns: 2,
            width: 7200,
            rowHeight: 1800,
            defaultGrid: true,
            resources,
          },
        });
        assert.equal(inserted.status, 'committed-with-snapshot', inserted.error);
        const [{ section, identity, cells }] = editor.getEditorState().content.createdTables;
        const { width, height } = cells.find((cell) => cell.row === 0 && cell.column === 1);
        const changed = await editor.dispatchCommand(EDIT_CREATED_CELL_PROPERTIES_COMMAND, {
          section,
          identity,
          row: 0,
          column: 1,
          expected: { width, height },
          appearance: { fill: requestedFill },
        });
        assert.equal(changed.status, 'committed-with-snapshot', changed.error);
        const { bytes } = await editor.save(
          format === 'hwp5' ? { allowStaleLayout: true } : undefined,
        );
        await reopened.load(bytes, { format, editable: true });
        const { content } = reopened.getEditorState();
        const { cells: plans } = tableBorderPaintIndex(content);
        assert.equal(plans.size, 4);
        const expectedState = requestedFill.kind === 'hatch' ? 'pattern' : 'linear_gradient';
        const visible = [...plans.values()]
          .map(({ fill }) => fill)
          .filter((fill) => fill?.state === expectedState);
        assert.equal(visible.length, 1);
        const [fill] = visible;
        if (requestedFill.kind === 'hatch') {
          assert.deepEqual(
            [fill.background, fill.color, fill.kind],
            ['#123456', '#873421', 'SLASH'],
          );
        } else {
          assert.equal(fill.angle, 90);
          assert.equal(fill.stops.length, 40);
          assert.deepEqual([fill.stops[0].color, fill.stops.at(-1).color], ['#123456', '#c478af']);
        }
      } finally {
        reopened.dispose();
        editor.dispose();
      }
    });
  }
