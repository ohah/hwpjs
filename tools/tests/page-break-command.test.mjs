import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import {
  INSERT_PAGE_BREAK_COMMAND,
  INSERT_COLUMN_BREAK_COMMAND,
  REDO_COMMAND,
  SPLICE_TEXT_COMMAND,
  UNDO_COMMAND,
} from '../../packages/core/src/commands/commands.ts';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createParagraphSelection } from '../../packages/core/src/state/paragraph-selection.ts';
import { createReaderRuntimeFactory } from '../../packages/core/src/runtime/reader-runtime.ts';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { nativeWasmExpectedSHA256 } from './helpers/native-wasm-pin.mjs';

const path = process.env.HWPJS_TEST_WASM;
assert.ok(path && isAbsolute(path), 'ExplicitNativeInputRequired');
const bytes = await readFile(path);
assert.equal(createHash('sha256').update(bytes).digest('hex'), nativeWasmExpectedSHA256());
const module = await WebAssembly.compile(bytes);
const runtimeFactory = createReaderRuntimeFactory({ wasmModule: module });

function committed(result) {
  assert.equal(result.status, 'committed-with-snapshot', result.error);
}

for (const format of ['hwp5', 'hwpx']) {
  for (const [kind, command] of [
    ['page', INSERT_PAGE_BREAK_COMMAND],
    ['column', INSERT_COLUMN_BREAK_COMMAND],
  ]) {
    test(`${format}: one ${kind} break, new paragraph caret, immediate input and saved reopen`, async () => {
      const editor = createEditor({ runtimeFactory });
      const state = () => editor.getEditorState();
      const flow = () =>
        (format === 'hwp5'
          ? state().content.currentParagraphFlows
          : state().content.paragraphFlows
        ).map((p) => Boolean(p[kind + '_break']));
      const select = (startUnit) =>
        createParagraphSelection(state(), { section: 0, paragraph: 0, startUnit });
      async function type(target, text) {
        committed(await editor.dispatchCommand(SPLICE_TEXT_COMMAND, { target, text }));
      }
      try {
        await editor.load(await createNewDocumentBytes(module, format), { format });
        await type(select(state().content.paragraphs[0].text.length), 'AB CD');
        const before = state();
        const target = select(before.content.paragraphs[0].text.indexOf('CD'));
        committed(await editor.dispatchCommand(command, { target }));
        assert.deepEqual(flow(), [false, true]);
        assert.equal(state().nativeHistoryRevision, before.nativeHistoryRevision + 1);
        assert.equal(state().content.paragraphs[1].text, 'CD');
        const caret = state().selection;
        assert.ok(caret);
        assert.deepEqual(
          [caret.section, caret.paragraph, caret.startUnit, caret.endUnit],
          [0, 1, 0, 0],
        );
        assert.equal(caret.operationRevision, state().operationRevision);
        const stale = await editor.dispatchCommand(command, { target });
        assert.equal(stale.status, 'rejected-unapplied');
        assert.equal(state().nativeHistoryRevision, before.nativeHistoryRevision + 1);
        await type(caret, 'X');
        assert.equal(state().content.paragraphs[1].text, 'XCD');
        committed(await editor.dispatchCommand(UNDO_COMMAND, { token: state().token }));
        assert.equal(state().content.paragraphs[1].text, 'CD');
        committed(await editor.dispatchCommand(UNDO_COMMAND, { token: state().token }));
        assert.deepEqual(flow(), [false]);
        committed(await editor.dispatchCommand(REDO_COMMAND, { token: state().token }));
        committed(await editor.dispatchCommand(REDO_COMMAND, { token: state().token }));
        const saved = await editor.save(format === 'hwp5' ? { allowStaleLayout: true } : {});
        await editor.load(saved.bytes, { format });
        assert.deepEqual(flow(), [false, true]);
        assert.equal(state().content.paragraphs[1].text, 'XCD');
      } finally {
        await editor.dispose();
      }
    });
  }
}
