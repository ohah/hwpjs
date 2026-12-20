import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createReaderRuntimeFactory,
  createWasmModuleLoader,
} from '../../packages/hwpjs/dist/runtime.js';

const wasm = await readFile(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
const digest = createHash('sha256').update(wasm).digest('hex');
assert.equal(digest, process.env.HWPJS_TEST_WASM_EXPECTED_SHA256);
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();

function insertion(kind) {
  if (kind === 'chart') {
    return [
      core.CREATE_CHART_COMMAND,
      {
        width: 12000,
        height: 5500,
        categories: ['가', '나', '다'],
        series: [{ name: '수량', values: [3, 0, 6] }],
      },
    ];
  }
  if (kind === 'equation') {
    return [
      core.INSERT_EQUATION_COMMAND,
      {
        script: 'x+y',
        width: 6000,
        height: 2000,
        baseLine: 85,
        baseUnit: 1000,
        version: 'Equation Version 60',
        font: 'HYhwpEQ',
      },
    ];
  }
  const foot = kind === 'foot';
  const format = {
    number_type: 'DIGIT',
    user_char: '',
    prefix_char: '',
    suffix_char: ')',
    superscript: false,
  };
  return [
    foot ? core.INSERT_FOOTNOTE_COMMAND : core.INSERT_ENDNOTE_COMMAND,
    {
      body: '주석😀',
      resources: { paragraph: 0, character: 0, style: 0 },
      format,
      body_paragraphs: true,
      initial_policies: [
        {
          section: 0,
          shape: {
            format: { ...format },
            line_length: foot ? -1 : -4,
            line_type: 'SOLID',
            line_width: '0.12 mm',
            line_color: '#000000',
            between_notes: foot ? 283 : 0,
            below_line: 567,
            above_line: 850,
            start: 1,
            place: foot ? 'EACH_COLUMN' : 'END_OF_DOCUMENT',
            beneath_text: false,
          },
        },
      ],
    },
  ];
}

for (const kind of ['equation', 'chart', 'foot', 'end']) {
  for (const cellTarget of [true, false]) {
    test(
      'public HWPX ' +
        kind +
        ' with unsaved default grid at ' +
        (cellTarget ? 'created cell' : 'body'),
      async () => {
        const editor = core.createEditor({
          runtimeFactory: createReaderRuntimeFactory({ wasmModule }),
        });
        const state = () => editor.getEditorState();
        const save = async () => Buffer.from((await editor.save({})).bytes);
        const apply = async (command, payload) => {
          const result = await editor.dispatchCommand(command, payload);
          assert.equal(result.status, 'committed-with-snapshot', result.error);
        };
        try {
          await editor.createDocument({ format: 'hwpx' });
          const { resources } = core.getTableInsertAvailability(state(), state().selection);
          await apply(core.INSERT_TABLE_COMMAND, {
            target: state().selection,
            options: {
              rows: 2,
              columns: 2,
              width: 36000,
              rowHeight: 9000,
              resources,
              defaultGrid: true,
            },
          });
          const identity = state().content.createdTables[0].identity;
          const text = '앞😀뒤';
          for (const column of [0, 1]) {
            const target = await editor.getCreatedCellTextTarget(
              { section: 0, identity, row: 0, column },
              { startUnit: 0, endUnit: 0 },
            );
            await apply(core.SPLICE_TEXT_COMMAND, {
              target,
              text,
              selectionVersion: state().stateVersion,
            });
          }
          const revision = state().nativeHistoryRevision;
          const before = await save();
          const target = await editor.getInlineObjectInsertTarget(
            cellTarget
              ? { section: 0, created_cell: { identity, row: 0, column: 1 } }
              : { section: 0, paragraph: 1 },
            cellTarget ? 3 : 0,
          );
          assert.equal(target.address.owner.kind, cellTarget ? 'createdCell' : 'body');
          const [command, options] = insertion(kind);
          await apply(command, { target, options, selectionVersion: state().stateVersion });
          assert.equal(state().nativeHistoryRevision, revision + 1);
          const verify = () => {
            const rows = state().content.paragraphs.filter((p) => p.tableCell);
            assert.deepEqual(
              rows.map((p) => p.text),
              [text, cellTarget ? '앞😀\ufffc뒤' : text, '', ''],
            );
          };
          const bytes = await save();
          assert.notDeepEqual(bytes, before);
          verify();
          await editor.undo();
          assert.equal(state().content.createdTables[0].identity, identity);
          assert.deepEqual(await save(), before);
          await editor.redo();
          assert.deepEqual(await save(), bytes);
          await editor.load(new Uint8Array(bytes), { format: 'hwpx', editable: true });
          verify();
          assert.deepEqual(await save(), bytes);
        } finally {
          await editor.dispose();
        }
      },
    );
  }
}
