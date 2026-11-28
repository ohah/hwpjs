import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

const wasmPath = process.env.HWPJS_TEST_HWP5_NOTE_DELETE_WASM;
test(
  'HWP5 deletes exact footnote and endnote references through the optional WASM ABI',
  { skip: !wasmPath },
  async () => {
    const current = await WebAssembly.compile(await readFile(wasmPath));
    const input = await readFile('legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp');
    for (const [kind, paragraph, start] of [
      ['footnote', 0, 20],
      ['endnote', 3, 4],
    ]) {
      const sdk = await createExperimentalHwp5Editor(current, input);
      try {
        assert.equal(sdk.supportsNoteDeletionAbi(), true);
        sdk.enableHistoryV2();
        const [reference] = sdk.currentSourceReferences(0, {
          first: paragraph,
          count: 1,
        }).references;
        const interior = sdk.deleteNote({ reference, start: start + 1 });
        assert.equal(interior.application, 'unapplied');
        assert.match(interior.error, /SplitControlToken/);
        const outcome = sdk.deleteNote({ reference, start });
        assert.equal(outcome.application, 'applied', JSON.stringify(outcome));
        assert.equal(outcome.changed, true);
        const output = sdk.save({ allowStaleLayout: true }).bytes;
        const reopened = await createExperimentalHwp5Editor(current, output);
        try {
          const notes = reopened.noteSources(0);
          assert.equal(notes.length, 3);
          assert.deepEqual(
            notes.filter((note) => note.kind === kind).map((note) => note.number),
            [1],
          );
          assert.deepEqual(
            notes.filter((note) => note.kind !== kind).map((note) => note.number),
            [1, 2],
          );
          assert.equal(reopened.paragraphFlow(0).length, 5);
        } finally {
          reopened.close();
        }
        assert.equal(sdk.undo(), true);
        assert.deepEqual(sdk.save({ allowStaleLayout: true }).bytes, Uint8Array.from(input));
        assert.equal(sdk.redo(), true);
        assert.deepEqual(sdk.save({ allowStaleLayout: true }).bytes, output);
      } finally {
        sdk.close();
      }
    }
  },
);
