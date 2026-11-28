import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {
  createEditor,
  createParagraphSelection,
  getNoteInsertAvailability,
  getNoteDeleteAvailability,
  DELETE_NOTE_COMMAND,
  INSERT_ENDNOTE_COMMAND,
  INSERT_FOOTNOTE_COMMAND,
  UNDO_COMMAND,
} from '../../src/index.ts';
import { createReaderRuntimeFactory } from '../../src/runtime.ts';
import { createExperimentalHwp5Editor } from '../../../../js/hwp5-editor.mjs';

const wasmPath = process.env.HWPJS_TEST_HWP5_NOTE_WASM;
test(
  'Core HWP5 note insertion maps a live body caret through the runtime and saves',
  { skip: !wasmPath },
  async () => {
    const original = await readFile(
      'legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp',
    );
    const module = await WebAssembly.compile(await readFile(wasmPath!));
    for (const [command, paragraph, kind] of [
      [INSERT_FOOTNOTE_COMMAND, 0, 'footnote'],
      [INSERT_ENDNOTE_COMMAND, 3, 'endnote'],
    ] as const) {
      const editor = createEditor({
        runtimeFactory: createReaderRuntimeFactory({ wasmModule: module }),
      });
      try {
        await editor.load(original, { format: 'hwp5', editable: true });
        const loaded = editor.getEditorState();
        assert.equal(getNoteInsertAvailability(loaded).enabled, false);
        const row = (loaded.content as any).paragraphs.find(
          (value: any) => value.section === 0 && value.paragraph === paragraph,
        );
        assert.ok(row?.text.length);
        const target = createParagraphSelection(loaded, {
          section: 0,
          paragraph,
          startUnit: row.text.length,
        });
        const selection = await editor.setSelection(target);
        assert.deepEqual(getNoteInsertAvailability(selection), { enabled: true });
        const payload = {
          target: selection.selection as NonNullable<typeof selection.selection>,
          selectionVersion: selection.stateVersion,
          options: { body: '새 주석 😀', resources: { paragraph: 0, character: 0, style: 0 } },
        };
        const applied = await editor.dispatchCommand(command, payload);
        assert.equal(applied.status, 'committed-with-snapshot', applied.error);
        const saved = (await editor.save({ allowStaleLayout: true })).bytes;
        const reopened = await createExperimentalHwp5Editor(module, saved);
        try {
          const site = reopened
            .noteSources(0)
            .find((item) => item.kind === kind && item.number === 3);
          assert.equal(site?.paragraph, paragraph);
          const body = reopened
            .paragraphFlow(0)
            .find((entry) => entry.parent_node === site.control_node);
          assert.ok(body);
          assert.match(reopened.text(0, body.paragraph), /새 주석 😀\r$/u);
        } finally {
          reopened.close();
        }
        const stale = await editor.dispatchCommand(command, payload);
        assert.equal(stale.status, 'rejected-unapplied');
        assert.deepEqual((await editor.save({ allowStaleLayout: true })).bytes, saved);
        const undone = await editor.dispatchCommand(UNDO_COMMAND, {
          token: editor.getEditorState().token,
        });
        assert.equal(undone.status, 'committed-with-snapshot', undone.error);
        assert.deepEqual(
          (await editor.save({ allowStaleLayout: true })).bytes,
          Uint8Array.from(original),
        );
      } finally {
        await editor.dispose();
      }
    }
  },
);

const deleteWasm = process.env.HWPJS_TEST_HWP5_NOTE_DELETE_WASM;
test(
  'Core HWP5 note deletion binds the selected displayed reference and saves',
  { skip: !deleteWasm },
  async () => {
    const original = await readFile(
      'legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp',
    );
    const module = await WebAssembly.compile(await readFile(deleteWasm!));
    for (const kind of ['footnote', 'endnote']) {
      const editor = createEditor({
        runtimeFactory: createReaderRuntimeFactory({ wasmModule: module }),
      });
      try {
        await editor.load(original, { format: 'hwp5', editable: true });
        const loaded = editor.getEditorState();
        assert.equal(getNoteDeleteAvailability(loaded).enabled, false);
        const note = (loaded.content as any).hwp5Notes.find((value: any) => value.kind === kind);
        assert.ok(note);
        const target = createParagraphSelection(loaded, {
          section: note.section,
          paragraph: note.hostParagraph,
          startUnit: note.anchorUnit,
        });
        const before = await editor.setSelection(target);
        assert.deepEqual(getNoteDeleteAvailability(before), { enabled: true });
        const payload = {
          target: before.selection as NonNullable<typeof before.selection>,
          selectionVersion: before.stateVersion,
        };
        const result = await editor.dispatchCommand(DELETE_NOTE_COMMAND, payload);
        assert.equal(result.status, 'committed-with-snapshot', result.error);
        const saved = (await editor.save({ allowStaleLayout: true })).bytes;
        const reopened = await createExperimentalHwp5Editor(module, saved);
        try {
          const sites = reopened.noteSources(0);
          assert.deepEqual(
            sites.filter((item) => item.kind === kind).map((item) => item.number),
            [1],
          );
          assert.deepEqual(
            sites.filter((item) => item.kind !== kind).map((item) => item.number),
            [1, 2],
          );
        } finally {
          reopened.close();
        }
        const stale = await editor.dispatchCommand(DELETE_NOTE_COMMAND, payload);
        assert.equal(stale.status, 'rejected-unapplied');
        assert.deepEqual((await editor.save({ allowStaleLayout: true })).bytes, saved);
        const undone = await editor.dispatchCommand(UNDO_COMMAND, {
          token: editor.getEditorState().token,
        });
        assert.equal(undone.status, 'committed-with-snapshot', undone.error);
        assert.deepEqual(
          (await editor.save({ allowStaleLayout: true })).bytes,
          Uint8Array.from(original),
        );
      } finally {
        await editor.dispose();
      }
    }
  },
);
