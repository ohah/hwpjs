import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWPX_PICTURE_DELETE_ABI } from '../../js/abi-schema.mjs';
import { decodePictureSites } from '../../js/hwpx-picture-sites-wire.mjs';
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
    new URL(`../../apps/docs/docs/public/editor/fixtures/${name}.hwpx`, import.meta.url),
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
      return memory.copy(w.hwpx_edit_output_ptr(), w.hwpx_edit_output_len());
    } finally {
      w.hwpx_edit_output_free();
    }
  };
  ok(memory.withBytes(source, w.hwpx_edit_open));
  return {
    w,
    ok,
    enable: () => ok(send({}, w.hwpx_edit_history_enable_options)),
    verifyGroup(node) {
      const lease = JSON.parse(
        new TextDecoder().decode(output(w.hwpx_edit_drawing_delete_capture(0, node))),
      );
      ok(send(lease, w.hwpx_edit_drawing_delete_release));
    },
    textNodes: () =>
      JSON.parse(new TextDecoder().decode(output(w.hwpx_edit_drawing_text_bindings(0)))).map(
        (row) => row.owner.drawing_node,
      ),
    sites: () => decodePictureSites(output(w.hwpx_edit_picture_sites(0))),
    capture(pictureNode) {
      const receipt = JSON.parse(
        new TextDecoder().decode(output(w.hwpx_edit_picture_delete_capture(0, pictureNode))),
      );
      assert.deepEqual(Object.keys(receipt).sort(), ['leaseKey', 'schemaVersion']);
      assert.equal(receipt.schemaVersion, 1);
      assert.match(receipt.leaseKey, /^[1-9]\d{0,19}$/u);
      return receipt;
    },
    remove: (receipt) => send(receipt, w.hwpx_edit_delete_picture),
    release: (receipt) => send(receipt, w.hwpx_edit_picture_delete_release),
    save: () => Buffer.from(output(w.hwpx_edit_save())),
    pictureBytes: (pictureNode) => output(w.hwpx_edit_picture_bytes(0, pictureNode)),
  };
}

for (const [name, hash, count] of [
  ['anchored-picture', '91a6ddb492823d450b1b10432224074d804ff6feca8a37b78fce86bf5282cbfd', 1],
  ['shapepict-scaled', '6e9a29c8a2cc23e75bfaffbcefb2139ba9581de4201bc570137087f75a638c3d', 2],
]) {
  test(`HWPX picture deletion is one exact history step for ${name}`, async () => {
    const source = await fixture(name, hash);
    const editor = await open(source);
    const { w, ok } = editor;
    try {
      for (const [symbol, signature] of Object.entries(HWPX_PICTURE_DELETE_ABI)) {
        assert.equal(typeof w[symbol], 'function', symbol);
        assert.equal(w[symbol].length, signature.params.length, symbol);
      }
      assert.equal(w.hwpx_edit_picture_delete_version(), 1);
      const sites = editor.sites();
      assert.equal(sites.length, count);
      const [target, peer] = sites;
      const peerBytes = peer ? editor.pictureBytes(peer.pictureNode) : null;
      if (peer) assert.deepEqual(editor.pictureBytes(target.pictureNode), peerBytes);
      assert.equal(w.hwpx_edit_picture_delete_capture(0, target.pictureNode), 0);
      editor.enable();
      const revision = w.hwpx_edit_history_revision();
      const stale = editor.capture(target.pictureNode);
      const fresh = editor.capture(target.pictureNode);
      assert.notEqual(fresh.leaseKey, stale.leaseKey);
      assert.equal(editor.release(stale), 0);
      assert.equal(editor.remove({ ...fresh, pictureNode: target.pictureNode }), 0);
      assert.equal(editor.remove(stale), 0);
      assert.equal(w.hwpx_edit_history_revision(), revision);
      assert.deepEqual(editor.save(), source);
      ok(editor.remove(fresh));
      assert.equal(w.hwpx_edit_history_revision(), revision + 1);
      assert.equal(editor.remove(fresh), 0);
      const surviving = editor.sites();
      assert.equal(surviving.length, count - 1);
      if (peer) assert.deepEqual(editor.pictureBytes(surviving[0].pictureNode), peerBytes);
      const output = editor.save();
      ok(w.hwpx_edit_undo());
      assert.deepEqual(editor.save(), source);
      const retired = editor.capture(editor.sites()[0].pictureNode);
      ok(editor.release(retired));
      assert.equal(editor.remove(retired), 0);
      ok(w.hwpx_edit_redo());
      assert.deepEqual(editor.save(), output);

      const reopened = await open(output);
      try {
        assert.equal(reopened.sites().length, count - 1);
        assert.deepEqual(reopened.save(), output);
      } finally {
        reopened.w.hwpx_edit_close();
      }
    } finally {
      w.hwpx_edit_close();
    }
  });
}

test('HWPX deletes only the picture child through its group while the standalone anchor remains unsupported', async () => {
  const source = await fixture(
    'shapecontainer-2',
    'b357aab2a9a0cfbe8af671ec46d5bf6865fbb8c3f1a04fb17c89caa6f289b8af',
  );
  const editor = await open(source);
  try {
    editor.enable();
    const [child] = editor.sites();
    assert.equal(child.state, 'unsupported_anchor');
    const { w, ok } = editor;
    assert.equal(child.pictureNode, 61);
    assert.deepEqual(editor.textNodes(), [94, 122]);
    const image = editor.pictureBytes(61);
    const revision = w.hwpx_edit_history_revision();
    for (const wrong of [31, 41, 82, 94])
      assert.equal(w.hwpx_edit_picture_delete_capture(0, wrong), 0);
    const lease = editor.capture(child.pictureNode);
    assert.deepEqual(editor.save(), source);
    ok(editor.remove(lease));
    assert.equal(w.hwpx_edit_history_revision(), revision + 1);
    assert.equal(editor.remove(lease), 0);
    assert.deepEqual(editor.sites(), []);
    const saved = editor.save();
    ok(w.hwpx_edit_undo());
    assert.deepEqual(editor.pictureBytes(61), image);
    assert.deepEqual(editor.save(), source);
    ok(w.hwpx_edit_redo());
    assert.deepEqual(editor.save(), saved);
    const reopened = await open(saved);
    try {
      assert.deepEqual(reopened.sites(), []);
      assert.deepEqual(reopened.textNodes(), [73, 101]);
      reopened.enable();
      reopened.verifyGroup(31);
      assert.deepEqual(reopened.save(), saved);
    } finally {
      reopened.w.hwpx_edit_close();
    }
  } finally {
    editor.w.hwpx_edit_close();
  }
});
