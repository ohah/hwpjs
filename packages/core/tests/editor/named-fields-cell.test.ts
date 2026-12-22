import { strict as assert } from 'node:assert';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  createEditor,
  createParagraphSelection,
  CREATE_NAMED_FIELD_COMMAND,
  RENAME_NAMED_FIELD_COMMAND,
  SET_NAMED_FIELD_PARAMETERS_COMMAND,
  SET_NAMED_FIELD_VALUE_COMMAND,
  SPLICE_TEXT_COMMAND,
} from '../../src/index.ts';
import type { SelectionTarget } from '../../src/index.ts';
import { createReaderRuntimeFactory, createWorkerRuntimeFactory } from '../../src/runtime.ts';

const path = process.env.HWPJS_TEST_WASM;
assert(path, 'Explicit HWPJS_TEST_WASM required');
const wasmModule = await WebAssembly.compile(readFileSync(path));
const source = readFileSync(
  new URL(
    '../../../../apps/docs/docs/public/editor/fixtures/hwpx-table-insert-default-border.hwpx',
    import.meta.url,
  ),
);
interface Row {
  section: number;
  paragraph: number;
  text: string;
  tableCell?: unknown;
}

for (const [label, factory] of [
  ['ReaderRuntime', () => createReaderRuntimeFactory({ wasmModule })],
  ['Worker', () => createWorkerRuntimeFactory({ wasmModule })],
] as const) {
  test(`named fields ${label} creates, fills, renames and describes a table cell field`, async () => {
    const editor = createEditor({ runtimeFactory: factory() });
    const committed = (result: { status: string; error?: unknown }) =>
      assert.equal(result.status, 'committed-with-snapshot', String(result.error));
    const save = async () => (await editor.save({ allowStaleLayout: true })).bytes;
    const cell = () =>
      (editor.getEditorState().content as { paragraphs: Row[] }).paragraphs.find(
        (item) => item.tableCell,
      )!;
    const read = async (name: string) => {
      const found = await editor.readNamedField({ name });
      if (found.status !== 'found') throw Error(found.status);
      return found.field;
    };
    const write = () => ({
      token: editor.getEditorState().token,
      selectionVersion: editor.getEditorState().stateVersion,
    });
    const range = (startUnit: number, endUnit: number) =>
      createParagraphSelection(editor.getEditorState(), {
        section: cell().section,
        paragraph: cell().paragraph,
        startUnit,
        endUnit,
      });
    try {
      await editor.load(new Uint8Array(source), { format: 'hwpx', editable: true });
      const { owner } = range(0, 0);
      assert.match(owner, /^section:0:table:/);
      committed(
        await editor.dispatchCommand(SPLICE_TEXT_COMMAND, { target: range(0, 0), text: '셀 글자' }),
      );
      const before = await save();
      await editor.setSelection(range(2, 4));
      committed(
        await editor.dispatchCommand(CREATE_NAMED_FIELD_COMMAND, {
          target: editor.getEditorState().selection as SelectionTarget,
          selectionVersion: editor.getEditorState().stateVersion,
          expectedText: '글자',
          name: '셀 칸',
          direction: '안내',
          memo: '',
        }),
      );
      const created = await read('셀 칸');
      assert.equal(created.canSetValue, true);
      assert.deepEqual(
        [created.target?.owner, created.target?.startUnit, created.target?.endUnit],
        [owner, 2, 4],
      );
      assert.equal((await editor.moveToNamedField({ name: '셀 칸' })).status, 'moved');
      committed(
        await editor.dispatchCommand(SET_NAMED_FIELD_VALUE_COMMAND, {
          selector: { name: '셀 칸' },
          ...write(),
          expectedValue: '글자',
          text: '새 값 😀',
        }),
      );
      committed(
        await editor.dispatchCommand(RENAME_NAMED_FIELD_COMMAND, {
          selector: { name: '셀 칸' },
          ...write(),
          newName: '바꾼 칸',
        }),
      );
      const parameters = await editor.readNamedFieldParameters({ name: '바꾼 칸' });
      if (parameters.status !== 'found') throw Error(parameters.status);
      committed(
        await editor.dispatchCommand(SET_NAMED_FIELD_PARAMETERS_COMMAND, {
          selector: { name: '바꾼 칸' },
          ...write(),
          expected: parameters.parameters,
          direction: '새 안내',
          memo: '메모',
        }),
      );
      const after = await save();
      for (let step = 0; step < 4; step += 1) await editor.undo();
      assert.deepEqual(await save(), before);
      for (let step = 0; step < 4; step += 1) await editor.redo();
      assert.deepEqual(await save(), after);

      await editor.load(after, { format: 'hwpx', editable: true });
      const reopened = await read('바꾼 칸');
      assert.deepEqual(reopened.value, { status: 'available', text: '새 값 😀' });
      assert.equal(reopened.target?.owner, owner);
      assert.equal(cell().text, '셀 새 값 😀');
    } finally {
      await editor.dispose();
    }
  });
}
