import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWP5_PICTURE_DELETE_ABI } from '../../js/abi-schema.mjs';
import { decodeHwp5PictureSources } from '../../js/hwp5-picture-sources.mjs';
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
    anchors: () => JSON.parse(new TextDecoder().decode(output(w.hwp5_edit_drawing_anchors(0)))),
    groupTexts: () =>
      JSON.parse(new TextDecoder().decode(output(w.hwp5_edit_drawing_list_print_sources(0)))).rows,
    pictures: () => decodeHwp5PictureSources(output(w.hwp5_edit_picture_sources(0, 2))),
    capture(pictureNode) {
      const lease = JSON.parse(
        new TextDecoder().decode(output(w.hwp5_edit_picture_delete_capture(0, pictureNode))),
      );
      assert.deepEqual(Object.keys(lease).sort(), ['leaseKey', 'schemaVersion']);
      assert.equal(lease.schemaVersion, 1);
      assert.match(lease.leaseKey, /^[1-9]\d{0,19}$/u);
      return lease;
    },
    remove: (lease) => send(lease, w.hwp5_edit_delete_picture),
    release: (lease) => send(lease, w.hwp5_edit_picture_delete_release),
    save: () => Buffer.from(output(w.hwp5_edit_save(1))),
    resource: (id) => output(w.hwp5_edit_binary_resource(id, 8 * 1024 * 1024)),
    error: () => memory.error().message,
  };
}

for (const [name, hash, count] of [
  ['anchored-picture', '06f558d278cb6886866ab743ee2230f45d54f4042a70579f8795bd3ed6057036', 1],
  ['picture-resize', '6b2010227e9d6cd41c242e0a29281eddb58f8f618c5df137c4ca3d518665dda2', 1],
  ['shapepict-scaled', '51420635f5d02f2a79e8f301081e8c2c245a881922ce8a90a4d5ee80c61b06bf', 2],
]) {
  test(`HWP5 picture deletion preserves BinData and exact history for ${name}`, async () => {
    const source = await fixture(name, hash);
    const editor = await open(source);
    const { w, ok } = editor;
    try {
      for (const [symbol, signature] of Object.entries(HWP5_PICTURE_DELETE_ABI)) {
        assert.equal(typeof w[symbol], 'function', symbol);
        assert.equal(w[symbol].length, signature.params.length, symbol);
      }
      assert.equal(w.hwp5_edit_picture_delete_version(), 1);
      const pictures = editor.pictures();
      assert.equal(pictures.length, count);
      const [target, peer] = pictures;
      if (peer) assert.equal(peer.bin_data_id, target.bin_data_id);
      const { picture_node: picture, component_node: component, bin_data_id: resource } = target;
      const originalResource = editor.resource(resource);
      assert.equal(w.hwp5_edit_picture_delete_capture(0, picture), 0);
      editor.enable();
      const revision = w.hwp5_edit_history_revision();
      assert.equal(w.hwp5_edit_picture_delete_capture(0, component), 0);
      const stale = editor.capture(picture);
      const current = editor.capture(picture);
      assert.notEqual(stale.leaseKey, current.leaseKey);
      assert.equal(editor.release(stale), 0);
      assert.equal(editor.remove(stale), 0);
      assert.equal(editor.remove({ ...current, pictureNode: picture }), 0);
      assert.equal(w.hwp5_edit_history_revision(), revision);
      assert.deepEqual(editor.save(), source);
      ok(editor.remove(current));
      assert.equal(w.hwp5_edit_history_revision(), revision + 1);
      assert.equal(editor.remove(current), 0);
      const retained = editor.pictures();
      assert.deepEqual(
        retained.map((picture) => picture.instance_id),
        peer ? [peer.instance_id] : [],
      );
      assert.deepEqual(editor.resource(resource), originalResource);
      assert.equal(w.hwp5_edit_save(0), 0);
      assert.match(editor.error(), /LayoutReflowRequired/u);
      const output = editor.save();
      ok(w.hwp5_edit_undo());
      assert.deepEqual(editor.save(), source);
      const released = editor.capture(picture);
      ok(editor.release(released));
      assert.equal(editor.remove(released), 0);
      ok(w.hwp5_edit_redo());
      assert.deepEqual(editor.save(), output);
      const reopened = await open(output);
      try {
        assert.deepEqual(reopened.pictures(), retained);
        assert.deepEqual(reopened.resource(resource), originalResource);
        assert.deepEqual(reopened.save(), output);
      } finally {
        reopened.w.hwp5_edit_close();
      }
    } finally {
      w.hwp5_edit_close();
    }
  });
}

test('HWP5 removes the picture child only and retains the group, nested text and resource', async () => {
  const input = await fixture(
    'shapecontainer-2',
    'ae472cab4acc514a61179a09ca6aede04dccfeacdbfc59c0cff023b252d3ef42',
  );
  const editor = await open(input);
  try {
    const [picture] = editor.pictures();
    const { w, ok } = editor;
    assert.equal(picture.picture_node, 17);
    const anchors = editor.anchors();
    assert.deepEqual(
      anchors.map((a) => a.component_node),
      [13],
    );
    const resource = editor.resource(picture.bin_data_id);
    const owners = (e) => e.groupTexts().map((t) => [t.root_node, t.owner_node, t.list_node]);
    assert.deepEqual(owners(editor), [
      [13, 19, 20],
      [13, 26, 27],
    ]);
    editor.enable();
    const revision = w.hwp5_edit_history_revision();
    for (const wrong of [13, 14, 16, 18])
      assert.equal(w.hwp5_edit_picture_delete_capture(0, wrong), 0);
    const lease = editor.capture(picture.picture_node);
    assert.deepEqual(editor.save(), input);
    ok(editor.remove(lease));
    assert.equal(w.hwp5_edit_history_revision(), revision + 1);
    assert.equal(editor.remove(lease), 0);
    assert.deepEqual(editor.pictures(), []);
    assert.deepEqual(editor.anchors(), anchors);
    assert.equal(w.hwp5_edit_save(0), 0);
    assert.match(editor.error(), /LayoutReflowRequired/u);
    const saved = editor.save();
    ok(w.hwp5_edit_undo());
    assert.deepEqual(editor.save(), input);
    ok(w.hwp5_edit_redo());
    assert.deepEqual(editor.save(), saved);
    const reopened = await open(saved);
    try {
      assert.deepEqual(reopened.anchors(), anchors);
      assert.deepEqual(reopened.pictures(), []);
      assert.deepEqual(owners(reopened), [
        [13, 17, 18],
        [13, 24, 25],
      ]);
      assert.deepEqual(reopened.resource(picture.bin_data_id), resource);
      assert.deepEqual(reopened.save(), saved);
    } finally {
      reopened.w.hwp5_edit_close();
    }
  } finally {
    editor.w.hwp5_edit_close();
  }
});
