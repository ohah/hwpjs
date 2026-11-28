import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { createCfbReader } from '../../../../js/cfb.mjs';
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

for (const [section, wasmPath, name, continues, multiline, decorated] of [
  [
    1,
    process.env.HWPJS_TEST_HWP5_NOTE_SECTION_WASM,
    'second section with independent numbering',
    false,
  ],
  [
    0,
    process.env.HWPJS_TEST_HWP5_NOTE_DOCUMENT_START_WASM,
    'first section before a numbering restart',
    false,
  ],
  [
    1,
    process.env.HWPJS_TEST_HWP5_NOTE_CONTINUED_WASM,
    'second section with inherited numbering',
    true,
  ],
  [
    1,
    process.env.HWPJS_TEST_HWP5_NOTE_MULTILINE_WASM,
    'second section with a multi-paragraph note body',
    true,
    true,
  ],
  [
    1,
    process.env.HWPJS_TEST_HWP5_NOTE_DECORATIONS_WASM,
    'second section with custom note number characters',
    true,
    false,
    true,
  ],
] as const) {
  test('Core edits HWP5 notes in the ' + name, { skip: !wasmPath }, async () => {
    const source = await readFile(
      'legacy/rust/crates/hwp-core/tests/fixtures/footnote-endnote.hwp',
    );
    const module = await WebAssembly.compile(await readFile(wasmPath!));
    const cfb = await createCfbReader(module);
    const editor = createEditor({
      runtimeFactory: createReaderRuntimeFactory({ wasmModule: module }),
    });
    try {
      cfb.parse(source, { strict: true });
      const original = cfb.document();
      const documentInfo = original.nodes.find((row) => row.name === 'DocInfo');
      const body = original.nodes.findIndex((row) => row.name === 'BodyText');
      const first = original.nodes.find((row) => row.parent === body && row.name === 'Section0');
      assert.ok(first && documentInfo && body > 0);
      const info = inflateRawSync(documentInfo.content);
      assert.equal(info.readUInt32LE(0) & 1023, 16);
      info.writeUInt16LE(2, 4);
      documentInfo.content = deflateRawSync(info);
      const blob = inflateRawSync(first.content);
      let policies = 0;
      let shifted = 0;
      for (let position = 0; position < blob.length;) {
        const word = blob.readUInt32LE(position);
        position += 4;
        let length = word >>> 20;
        if (length === 4095) {
          length = blob.readUInt32LE(position);
          position += 4;
        }
        const tag = word & 1023;
        if (tag === 74) {
          const flags = blob.readUInt32LE(position) & ~(3 << 10);
          blob.writeUInt32LE((flags | (continues ? 0 : 1 << 10)) >>> 0, position);
          if (decorated && policies === 1) {
            blob.writeUInt16LE(0x3010, position + 6);
            blob.writeUInt16LE(0x3011, position + 8);
          }
          policies++;
        } else if (continues && tag === 71) {
          const id = blob.toString('ascii', position, position + 4);
          if (id === '  nf' || id === '  ne') {
            blob.writeUInt32LE(blob.readUInt32LE(position + 4) + 2, position + 4);
            if (decorated && id === '  ne') {
              blob.writeUInt16LE(0x3010, position + 8);
              blob.writeUInt16LE(0x3011, position + 10);
            }
            shifted++;
          } else if (id === 'onta' && [1, 2].includes(blob[position + 4]! & 15)) {
            blob.writeUInt16LE(blob.readUInt16LE(position + 8) + 2, position + 8);
            if (decorated && (blob[position + 4]! & 15) === 2) {
              blob.writeUInt16LE(0x3010, position + 12);
              blob.writeUInt16LE(0x3011, position + 14);
            }
            shifted++;
          }
        }
        position += length;
      }
      assert.equal(policies, 2);
      assert.equal(shifted, continues ? 8 : 0);
      const secondSection = deflateRawSync(blob);
      if (section === 1 && !continues) first.content = secondSection;
      original.nodes.push({ name: 'Section1', parent: body, content: secondSection });
      const untouchedName = 'Section' + (1 - section);
      const untouched = original.nodes.find((item) => item.name === untouchedName);
      assert.ok(untouched);
      const bytes = cfb.write(original);

      await editor.load(bytes, { format: 'hwp5', editable: true });
      const loaded = editor.getEditorState();
      const note = (loaded.content as any).hwp5Notes.find(
        (item: any) => item.section === section && item.kind === 'endnote',
      );
      assert.ok(note);
      const caret = createParagraphSelection(loaded, {
        section,
        paragraph: note.hostParagraph,
        startUnit: note.anchorUnit,
      });
      const before = await editor.setSelection(caret);
      assert.deepEqual(getNoteDeleteAvailability(before), { enabled: true });
      assert.deepEqual(getNoteInsertAvailability(before), { enabled: true });
      const target = before.selection as NonNullable<typeof before.selection>;
      const result = await editor.dispatchCommand(INSERT_ENDNOTE_COMMAND, {
        target,
        selectionVersion: before.stateVersion,
        options: {
          body: multiline ? '첫 미주😀\r\n\n마지막 문단' : '새 미주 😀',
          resources: { paragraph: 0, character: 0, style: 0 },
        },
      });
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      const save = async () => (await editor.save({ allowStaleLayout: true })).bytes;
      const verify = async (data: Uint8Array, numbers: number[]) => {
        cfb.parse(data, { strict: true });
        const raw = cfb.document();
        const other = raw.nodes.find((item) => item.name === untouchedName);
        assert.deepEqual(Buffer.from(other?.content ?? []), Buffer.from(untouched.content));
        const sdk = await createExperimentalHwp5Editor(module, data);
        try {
          const notes = sdk.noteSources(section).filter((item) => item.kind === 'endnote');
          assert.deepEqual(
            notes.map((item) => item.number),
            numbers,
          );
          if (decorated)
            for (const note of notes) {
              assert.equal(note.prefix, 0x3010);
              assert.equal(note.suffix, 0x3011);
            }
          if (multiline)
            assert.deepEqual(
              notes.map((item) => item.paragraph_count),
              numbers.length === 3 ? [3, 1, 1] : [1, 1],
            );
        } finally {
          sdk.close();
        }
      };
      await verify(await save(), continues ? [3, 4, 5] : [1, 2, 3]);

      const inserted = editor.getEditorState();
      const second = (inserted.content as any).hwp5Notes.find(
        (item: any) => item.section === section && item.kind === 'endnote',
      );
      const removal = createParagraphSelection(inserted, {
        section,
        paragraph: second.hostParagraph,
        startUnit: second.anchorUnit,
      });
      const selected = await editor.setSelection(removal);
      const deleted = await editor.dispatchCommand(DELETE_NOTE_COMMAND, {
        target: selected.selection as NonNullable<typeof selected.selection>,
        selectionVersion: selected.stateVersion,
      });
      assert.equal(deleted.status, 'committed-with-snapshot', deleted.error);
      await verify(await save(), continues ? [3, 4] : [1, 2]);
    } finally {
      await editor.dispose();
      cfb.close();
    }
  });
}
