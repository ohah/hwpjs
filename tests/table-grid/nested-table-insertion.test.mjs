// 표 셀, 글상자, 머리말에 새 표를 넣고 이어서 고치는 흐름을 두 형식에서 확인합니다.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  createParagraphSelection,
  DELETE_ORIGINAL_TABLE_COMMAND,
  EDIT_SOURCE_TABLE_GRID_COMMAND,
  INSERT_IMAGE_COMMAND,
  INSERT_TABLE_COMMAND,
  MERGE_SOURCE_TABLE_CELLS_COMMAND,
  SPLICE_TEXT_COMMAND,
  UNDO_COMMAND,
} from '../../packages/core/src/index.ts';
import { createReaderRuntimeFactory } from '../../packages/core/src/runtime.ts';
import { createWasmModuleLoader } from '../../packages/core/src/wasm-module-loader.ts';
import { layoutHwp5PageContent } from '../../web/preview/hwp5-page-layout.mjs';
import { layoutPageContent } from '../../web/preview/page-content-layout.mjs';
import { paragraphSelectionOwner } from '../../web/preview/paragraph-selection.mjs';

// The loader knows the engine by its bytes, which table deletion asks for.
const wasm = readFileSync(process.env.HWPJS_TEST_WASM);
const loadWasmModule = createWasmModuleLoader({ fetch: async () => new Response(wasm) });
const fixtures = new URL('../../legacy/rust/crates/hwp-core/tests/fixtures/', import.meta.url);
const measure = (text) => ({ width: text.length * 8, height: 40 / 3 });

async function open(format, bytes) {
  const editor = createEditor({ runtimeFactory: createReaderRuntimeFactory({ loadWasmModule }) });
  await editor.load(Uint8Array.from(bytes), { format, editable: true });
  return editor;
}
const imageBytes = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
);
const hosts = [
  ['a cell', 'table', /^section:0:table:/],
  ['a text box', 'textbox', /^section:0:drawing:\d+:text:/],
  ['a header', 'headerfooter', /^section:0:header:/],
  ['a footnote', 'footnote-endnote', /^section:0:footnote:/],
  ['an endnote', 'footnote-endnote', /^section:0:endnote:/],
];

for (const format of ['hwp5', 'hwpx'])
  for (const [name, file, owner] of hosts)
    test(`${format} a table in ${name} is a table like any other`, async () => {
      const bytes = readFileSync(
        new URL(`${file}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`, fixtures),
      );
      const editor = await open(format, bytes);
      const state = () => editor.getEditorState();
      const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
      const run = async (command, payload) => {
        const result = await editor.dispatchCommand(command, payload);
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        return result.reply;
      };
      const capture = (read) => {
        const surface = editor.acquireInputSurface({
          commitComposition: () => 'unchanged',
          cancelComposition() {},
        });
        const target = read(surface);
        assert.ok(target);
        return { target, release: () => surface.release() };
      };
      try {
        const original = await save();
        const host = state().content.paragraphs.find((row) =>
          owner.test(paragraphSelectionOwner(row) ?? ''),
        );
        await editor.setSelection(
          createParagraphSelection(state(), {
            section: 0,
            paragraph: host.paragraph,
            startUnit: host.text.length,
          }),
        );
        const ids = state().content.tableCreationResources;
        const { table } = await run(INSERT_TABLE_COMMAND, {
          target: state().selection,
          options: {
            rows: 2,
            columns: 2,
            width: 3000,
            rowHeight: 1000,
            resources: Object.fromEntries(Object.entries(ids).map(([key, list]) => [key, list[0]])),
            defaultGrid: true,
            sourceTable: true,
          },
        });
        await run(SPLICE_TEXT_COMMAND, { target: state().selection, text: '안쪽' });

        const shown = () =>
          state().content.tables.find(
            (item) => item.hostParagraph === host.paragraph && item.rows > 1 && item.columns > 1,
          );
        assert.equal(shown().tableNode, table.node);
        const layout = (format === 'hwp5' ? layoutHwp5PageContent : layoutPageContent)(
          state().content,
          measure,
          20000,
          { wideTables: true },
        );
        assert.equal(layout.state, 'paginated', layout.error);
        assert.equal(layout.boxes.filter((box) => box.tableNode === table.node).length, 4);
        assert.ok(layout.rows.some((row) => row.text === '안쪽' && row.tableNode === table.node));

        const { rows, columns, tableNode } = shown();
        await run(EDIT_SOURCE_TABLE_GRID_COMMAND, {
          section: 0,
          tableNode,
          expectedRows: rows,
          expectedColumns: columns,
          action: 'insert-row',
          index: 1,
          ...(format === 'hwp5' ? { layout: 'observed8' } : {}),
        });
        const grown = shown();
        assert.deepEqual([grown.rows, grown.columns, grown.cells.length], [3, 2, 6]);
        const merge = capture((surface) =>
          surface.captureSourceTableCellMerge(
            {
              section: 0,
              tableNode: grown.tableNode,
              rows: 3,
              columns: 2,
              cells: grown.cells
                .filter((cell) => cell.row === 2)
                .map(({ listNode, row, column, paragraphs }) => ({
                  listNode,
                  row,
                  column,
                  paragraphs,
                })),
            },
            () => true,
          ),
        );
        await run(MERGE_SOURCE_TABLE_CELLS_COMMAND, merge.target);
        merge.release();

        const reopened = await open(format, await save());
        const text = reopened
          .getEditorState()
          .content.paragraphs.find((row) => row.text === '안쪽' && row.tableCell);
        assert.ok(text);
        await reopened.dispose();

        const paragraph = shown().cells[0].paragraphs[0];
        await editor.setSelection(
          createParagraphSelection(state(), { section: 0, paragraph, startUnit: 0 }),
        );
        const { tableNode: selected, cells } = shown();
        const cell = capture((surface) =>
          surface.captureOriginalCellProperties(
            { section: 0, paragraph, tableNode: selected, listNode: cells[0].listNode },
            () => true,
          ),
        );
        await run(DELETE_ORIGINAL_TABLE_COMMAND, { selection: cell.target });
        cell.release();
        assert.equal(shown(), undefined);
        assert.equal(
          state().content.paragraphs.find((row) => row.paragraph === host.paragraph).text,
          host.text,
        );
        for (let step = 0; step < 5; step++) await run(UNDO_COMMAND, { token: state().token });
        assert.deepEqual(await save(), original);
      } finally {
        await editor.dispose();
      }
    });

for (const format of ['hwp5', 'hwpx'])
  for (const [name, file, owner] of hosts)
    test(`${format} a picture goes into a table in ${name} and typing goes on behind it`, async () => {
      const bytes = readFileSync(
        new URL(`${file}.${format === 'hwp5' ? 'hwp' : 'hwpx'}`, fixtures),
      );
      const editor = await open(format, bytes);
      const state = () => editor.getEditorState();
      const save = async () => Buffer.from((await editor.save({ allowStaleLayout: true })).bytes);
      const run = async (command, payload) => {
        const result = await editor.dispatchCommand(command, payload);
        assert.equal(result.status, 'committed-with-snapshot', result.error);
      };
      try {
        const original = await save();
        const { paragraph, text } = state().content.paragraphs.find((row) =>
          owner.test(paragraphSelectionOwner(row) ?? ''),
        );
        await editor.setSelection(
          createParagraphSelection(state(), { section: 0, paragraph, startUnit: text.length }),
        );
        const ids = state().content.tableCreationResources;
        await run(INSERT_TABLE_COMMAND, {
          target: state().selection,
          options: {
            rows: 2,
            columns: 2,
            width: 6000,
            rowHeight: 1000,
            resources: Object.fromEntries(Object.entries(ids).map(([key, list]) => [key, list[0]])),
            defaultGrid: true,
            sourceTable: true,
          },
        });
        const cell = state().selection.paragraph;
        await run(SPLICE_TEXT_COMMAND, { target: state().selection, text: '앞' });
        const at = createParagraphSelection(state(), {
          section: 0,
          paragraph: cell,
          startUnit: 1,
        });
        await editor.setSelection(at);
        await run(INSERT_IMAGE_COMMAND, {
          target:
            format === 'hwp5'
              ? state().selection
              : await editor.getInlineObjectInsertTarget(
                  // Paragraphs of the document count from one here.
                  { section: 0, paragraph: cell + 1 },
                  at.startUnit,
                ),
          selectionVersion: state().stateVersion,
          options: { imageBytes, width: 1000, height: 1000 },
        });
        assert.deepEqual(
          [state().selection?.paragraph, state().selection?.startUnit],
          [at.paragraph, 2],
        );
        await run(SPLICE_TEXT_COMMAND, { target: state().selection, text: '뒤' });
        const reopened = await open(format, await save());
        const rows = reopened.getEditorState().content.paragraphs;
        assert.equal(rows.filter((row) => row.text === '앞\ufffc뒤' && row.tableCell).length, 1);
        await reopened.dispose();
        for (let step = 0; step < 4; step++) await run(UNDO_COMMAND, { token: state().token });
        assert.deepEqual(await save(), original);
      } finally {
        await editor.dispose();
      }
    });
