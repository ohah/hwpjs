import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWP5_DRAWING_DELETE_ABI } from '../../js/abi-schema.mjs';
import { createMemory } from '../../js/wasm-memory.mjs';

const path = process.env.HWPJS_TEST_WASM;
const digest = process.env.HWPJS_TEST_WASM_SHA256;
assert(path && /^[a-f0-9]{64}$/u.test(digest ?? ''), 'ExplicitCandidateWasmAndShaRequired');
const wasm = await readFile(path);
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.equal(sha256(wasm), digest);
const module = await WebAssembly.compile(wasm);

async function fixture(name, sha) {
  const source = await readFile(
    new URL(`../../apps/docs/docs/public/editor/fixtures/${name}.hwp`, import.meta.url),
  );
  assert.equal(sha256(source), sha);
  return source;
}

async function open(source) {
  const { exports: w } = await WebAssembly.instantiate(module);
  const memory = createMemory(w);
  const send = (value, invoke) =>
    memory.withBytes(new TextEncoder().encode(JSON.stringify(value)), invoke);
  const ok = (result) => assert.equal(result, 1, memory.error().message);
  const output = (result) => {
    ok(result);
    try {
      return memory.copy(w.hwp5_edit_output_ptr(), w.hwp5_edit_output_len());
    } finally {
      w.hwp5_edit_output_free();
    }
  };
  ok(memory.withBytes(source, w.hwp5_edit_open));
  return {
    w,
    ok,
    enable: () => ok(send({}, w.hwp5_edit_history_enable_options)),
    capture(componentNode) {
      const lease = JSON.parse(
        new TextDecoder().decode(output(w.hwp5_edit_drawing_delete_capture(0, componentNode))),
      );
      assert.deepEqual(Object.keys(lease).sort(), ['leaseKey', 'schemaVersion']);
      assert.equal(lease.schemaVersion, 1);
      assert.match(lease.leaseKey, /^[1-9]\d{0,19}$/u);
      return lease;
    },
    remove: (lease) => send(lease, w.hwp5_edit_delete_drawing),
    release: (lease) => send(lease, w.hwp5_edit_drawing_delete_release),
    save: (consent = 0) => Buffer.from(output(w.hwp5_edit_save(consent))),
    error: () => memory.error().message,
  };
}

const shaperectHash = '9367596c9285485306ac6dbec33ebf48700c06398554076431b57f0c82f6baef';
for (const [description, name, hash, component] of [
  ['bare rectangle', 'shaperect', shaperectHash, 13],
  ['same-host text box', 'shaperect', shaperectHash, 16],
  [
    'standalone text box',
    'hwp5-textbox-outer-margins',
    '2b8f1c51eb2505e911f20331c7e0d113e33c663451562bec63cc53f19bdd74d6',
    12,
  ],
]) {
  test(`HWP5 deletes the exact ${description} in one history step`, async () => {
    const source = await fixture(name, hash);
    const editor = await open(source);
    const { w, ok } = editor;
    try {
      for (const [symbol, signature] of Object.entries(HWP5_DRAWING_DELETE_ABI)) {
        assert.equal(typeof w[symbol], 'function', symbol);
        assert.equal(w[symbol].length, signature.params.length, symbol);
      }
      assert.equal(w.hwp5_edit_drawing_delete_version(), 1);
      assert.equal(w.hwp5_edit_drawing_delete_capture(0, component), 0);
      editor.enable();
      const revision = w.hwp5_edit_history_revision();
      assert.equal(w.hwp5_edit_drawing_delete_capture(0, component - 1), 0);
      const superseded = editor.capture(component);
      const released = editor.capture(component);
      assert.notEqual(released.leaseKey, superseded.leaseKey);
      assert.equal(editor.release(superseded), 0);
      assert.equal(editor.remove({ ...released, componentNode: component }), 0);
      ok(editor.release(released));
      assert.equal(editor.remove(released), 0);
      assert.equal(w.hwp5_edit_history_revision(), revision);
      assert.deepEqual(editor.save(), source);

      const receipt = editor.capture(component);
      ok(editor.remove(receipt));
      assert.equal(w.hwp5_edit_history_revision(), revision + 1);
      assert.equal(editor.remove(receipt), 0);
      assert.equal(w.hwp5_edit_save(0), 0);
      assert.equal(editor.error(), 'LayoutReflowRequired');
      const saved = editor.save(1);
      assert.notDeepEqual(saved, source);
      ok(w.hwp5_edit_undo());
      assert.deepEqual(editor.save(), source);
      ok(w.hwp5_edit_redo());
      assert.deepEqual(editor.save(1), saved);
      const reopened = await open(saved);
      try {
        assert.deepEqual(reopened.save(), saved);
      } finally {
        reopened.w.hwp5_edit_close();
      }
    } finally {
      w.hwp5_edit_close();
    }
  });
}
