import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as core from '../../packages/hwpjs/dist/index.js';
import {
  createWasmModuleLoader,
  createReaderRuntimeFactory,
} from '../../packages/hwpjs/dist/runtime.js';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';

const bytes = readFileSync(
  new URL('../../apps/docs/docs/public/editor/fixtures/hwp5-table-merge.hwp', import.meta.url),
);
const wasm = readFileSync(new URL('../../packages/hwpjs/dist/hwpjs.wasm', import.meta.url));
assert.equal(
  createHash('sha256').update(wasm).digest('hex'),
  process.env.HWPJS_TEST_WASM_EXPECTED_SHA256,
);
const wasmModule = await createWasmModuleLoader({ fetch: async () => new Response(wasm) })();
const options = {
  script: 'x over y',
  width: 6000,
  height: 2000,
  baseLine: 85,
  baseUnit: 1000,
  version: 'Equation Version 60',
  font: 'HYhwpEQ',
  colorRgb: 0,
  lineMode: false,
};

for (const [paragraph, startUnit] of [
  [2, 0],
  [1, 3],
  [6, 1],
]) {
  test(`HWP5 original cell ${paragraph} retains the source paragraph and history after equation insertion`, async () => {
    const e = core.createEditor({ runtimeFactory: createReaderRuntimeFactory({ wasmModule }) });
    const save = async () => Buffer.from((await e.save({ allowStaleLayout: true })).bytes);
    try {
      await e.load(new Uint8Array(bytes), { format: 'hwp5', editable: true });
      const initial = e.getEditorState();
      const text = initial.content.paragraphs.map((p) => p.text);
      const host = initial.content.paragraphs[paragraph];
      const target = core.createParagraphSelection(initial, {
        section: 0,
        paragraph,
        startUnit,
        endUnit: startUnit,
      });
      await e.setSelection(target);
      const current = e.getEditorState();
      const payload = {
        target: current.selection,
        selectionVersion: current.stateVersion,
        options,
      };
      const result = await e.dispatchCommand(core.INSERT_EQUATION_COMMAND, payload);
      assert.equal(result.status, 'committed-with-snapshot', result.error);
      assert.equal(e.getEditorState().nativeHistoryRevision, 1);
      const expected = text.slice();
      expected[paragraph] = host.text.slice(0, startUnit) + '\ufffc' + host.text.slice(startUnit);
      assert.deepEqual(
        e.getEditorState().content.paragraphs.map((p) => p.text),
        expected,
      );
      const inserted = await save();
      const fresh = await createExperimentalHwp5Editor(wasmModule, new Uint8Array(inserted));
      try {
        const sites = fresh.equationSites(0);
        assert.equal(sites.length, 1);
        const [site] = sites;
        assert.equal(site.paragraph, paragraph);
        assert.equal(site.currentUnit, startUnit);
        assert.equal(String(site.paragraphNode), host.currentReference.id);
        assert.equal(
          fresh.equationSource(0, site.equationNode, 'with-font').script,
          options.script,
        );
        assert.deepEqual(Buffer.from(fresh.save({ allowStaleLayout: true }).bytes), inserted);
      } finally {
        fresh.close();
      }
      const stale = await e.dispatchCommand(core.INSERT_EQUATION_COMMAND, payload);
      assert.equal(stale.status, 'rejected-unapplied');
      assert.deepEqual(await save(), inserted);
      await e.dispatchCommand(core.UNDO_COMMAND, { token: e.getEditorState().token });
      assert.deepEqual(await save(), bytes);
      await e.dispatchCommand(core.REDO_COMMAND, { token: e.getEditorState().token });
      assert.deepEqual(await save(), inserted);
    } finally {
      await e.dispose();
    }
  });
}
