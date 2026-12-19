import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { HWPX_DRAWING_DELETE_ABI } from '../../js/abi-schema.mjs';
import { decodeLineNodes } from '../../js/hwpx-line-display-wire.mjs';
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
  const jsonOutput = (result) => JSON.parse(new TextDecoder().decode(output(result)));
  ok(memory.withBytes(source, w.hwpx_edit_open));
  return {
    w,
    ok,
    enable: () => ok(send({}, w.hwpx_edit_history_enable_options)),
    pictures: () => decodePictureSites(output(w.hwpx_edit_picture_sites(0))),
    pictureBytes: (node) => output(w.hwpx_edit_picture_bytes(0, node)),
    lineNodes: () => decodeLineNodes(output(w.hwpx_edit_line_nodes(0))),
    textOwners: () => jsonOutput(w.hwpx_edit_drawing_text_bindings(0)).map(({ owner }) => owner),
    capture(drawingNode) {
      const receipt = jsonOutput(w.hwpx_edit_drawing_delete_capture(0, drawingNode));
      assert.deepEqual(Object.keys(receipt).sort(), ['leaseKey', 'schemaVersion']);
      assert.equal(receipt.schemaVersion, 1);
      assert.match(receipt.leaseKey, /^[1-9]\d{0,19}$/u);
      return receipt;
    },
    remove: (receipt) => send(receipt, w.hwpx_edit_delete_drawing),
    release: (receipt) => send(receipt, w.hwpx_edit_drawing_delete_release),
    save: () => Buffer.from(output(w.hwpx_edit_save())),
  };
}

const rectangleFixture = 'f318c22febe4187339347674973d7063e5e9202f322cf4efa932b5f218b6939d';

for (const [description, target, peer] of [
  ['rectangle', 31, 52],
  ['text box', 52, 31],
]) {
  test(`HWPX drawing deletion of an original ${description} is one history step`, async () => {
    const source = await fixture('shaperect', rectangleFixture);
    const editor = await open(source);
    const { w, ok } = editor;
    try {
      for (const [symbol, signature] of Object.entries(HWPX_DRAWING_DELETE_ABI)) {
        assert.equal(typeof w[symbol], 'function', symbol);
        assert.equal(w[symbol].length, signature.params.length, symbol);
      }
      assert.equal(w.hwpx_edit_drawing_delete_version(), 1);
      assert.deepEqual(
        editor.textOwners().map(({ drawing_node }) => drawing_node),
        [52],
      );
      assert.equal(w.hwpx_edit_drawing_delete_capture(0, target), 0);
      editor.enable();
      const revision = w.hwpx_edit_history_revision();
      const superseded = editor.capture(peer);
      const receipt = editor.capture(target);
      assert.notEqual(receipt.leaseKey, superseded.leaseKey);
      assert.equal(editor.release(superseded), 0);
      assert.equal(editor.remove(superseded), 0);
      assert.equal(editor.remove({ ...receipt, drawingNode: target }), 0);
      assert.equal(w.hwpx_edit_history_revision(), revision);
      assert.deepEqual(editor.save(), source);

      ok(editor.remove(receipt));
      assert.equal(w.hwpx_edit_history_revision(), revision + 1);
      assert.equal(editor.remove(receipt), 0);
      const saved = editor.save();
      assert.notDeepEqual(saved, source);
      ok(w.hwpx_edit_undo());
      assert.deepEqual(editor.save(), source);
      const released = editor.capture(peer);
      ok(editor.release(released));
      assert.equal(editor.remove(released), 0);
      ok(w.hwpx_edit_redo());
      assert.deepEqual(editor.save(), saved);

      const reopened = await open(saved);
      try {
        assert.deepEqual(reopened.save(), saved);
        const textOwners = reopened.textOwners();
        assert.equal(textOwners.length, target === 52 ? 0 : 1);
        reopened.enable();
        // Node ordinals can shift when an earlier drawing is removed from the XML.
        const survivingNode = textOwners[0]?.drawing_node ?? peer;
        reopened.ok(reopened.release(reopened.capture(survivingNode)));
        assert.deepEqual(reopened.save(), saved);
      } finally {
        reopened.w.hwpx_edit_close();
      }
    } finally {
      w.hwpx_edit_close();
    }
  });
}

test('HWPX drawing deletion removes an original captioned text box in one history step', async () => {
  const source = await fixture(
    'textbox',
    '4072a0356a79ebcbe98dcd9a50d984e3b6e59d64400d154fcf2fbc342b17f5a5',
  );
  const editor = await open(source);
  try {
    assert.deepEqual(
      editor.textOwners().map(({ drawing_node, kind }) => [drawing_node, kind]),
      [
        [31, 'text'],
        [31, 'caption'],
      ],
    );
    editor.enable();
    const revision = editor.w.hwpx_edit_history_revision();
    editor.ok(editor.remove(editor.capture(31)));
    assert.equal(editor.w.hwpx_edit_history_revision(), revision + 1);
    assert.deepEqual(editor.textOwners(), []);
    const saved = editor.save();
    assert.notDeepEqual(saved, source);
    editor.ok(editor.w.hwpx_edit_undo());
    assert.deepEqual(editor.save(), source);
    editor.ok(editor.w.hwpx_edit_redo());
    assert.deepEqual(editor.save(), saved);
    const reopened = await open(saved);
    try {
      assert.deepEqual(reopened.textOwners(), []);
      assert.deepEqual(reopened.save(), saved);
    } finally {
      reopened.w.hwpx_edit_close();
    }
  } finally {
    editor.w.hwpx_edit_close();
  }
});

for (const [name, hash, node] of [
  ['shapecontainer-2', 'b357aab2a9a0cfbe8af671ec46d5bf6865fbb8c3f1a04fb17c89caa6f289b8af', 82],
]) {
  test(`HWPX drawing deletion refuses an unsupported owner in ${name}`, async () => {
    const source = await fixture(name, hash);
    const editor = await open(source);
    try {
      editor.enable();
      assert.equal(editor.w.hwpx_edit_drawing_delete_version(), 1);
      assert.equal(editor.w.hwpx_edit_drawing_delete_capture(0, node), 0);
      assert.deepEqual(editor.save(), source);
    } finally {
      editor.w.hwpx_edit_close();
    }
  });
}

test('HWPX line deletion keeps the other line selectable after reopening', async () => {
  const source = await fixture(
    'shapeline',
    'fe9116d11f11581ec26ab1b9331b4bc8f4d6f4937469e8fbc9b73249b3d417b8',
  );
  const editor = await open(source);
  try {
    assert.deepEqual(editor.lineNodes(), [31, 48]);
    editor.enable();
    const revision = editor.w.hwpx_edit_history_revision();
    editor.ok(editor.remove(editor.capture(31)));
    assert.equal(editor.w.hwpx_edit_history_revision(), revision + 1);
    const saved = editor.save();
    editor.ok(editor.w.hwpx_edit_undo());
    assert.deepEqual(editor.save(), source);
    editor.ok(editor.w.hwpx_edit_redo());
    assert.deepEqual(editor.save(), saved);
    const reopened = await open(saved);
    try {
      const nodes = reopened.lineNodes();
      assert.equal(nodes.length, 1);
      reopened.enable();
      reopened.ok(reopened.release(reopened.capture(nodes[0])));
      assert.deepEqual(reopened.save(), saved);
    } finally {
      reopened.w.hwpx_edit_close();
    }
  } finally {
    editor.w.hwpx_edit_close();
  }
});

test('HWPX group deletion removes one root and restores its child on undo', async () => {
  const source = await fixture(
    'shapecontainer-2',
    'b357aab2a9a0cfbe8af671ec46d5bf6865fbb8c3f1a04fb17c89caa6f289b8af',
  );
  const editor = await open(source);
  try {
    const [picture] = editor.pictures();
    assert.equal(picture.pictureNode, 61);
    const beforeResource = editor.pictureBytes(picture.pictureNode);
    assert.ok(beforeResource.length > 0);
    editor.enable();
    assert.equal(editor.w.hwpx_edit_picture_delete_capture(0, 31), 0);
    const revision = editor.w.hwpx_edit_history_revision();
    const staleChild = editor.capture(41);
    const root = editor.capture(31);
    assert.equal(editor.remove(staleChild), 0);
    assert.deepEqual(editor.save(), source);
    editor.ok(editor.remove(root));
    assert.equal(editor.w.hwpx_edit_history_revision(), revision + 1);
    assert.deepEqual(editor.pictures(), []);
    const saved = editor.save();
    editor.ok(editor.w.hwpx_edit_undo());
    assert.deepEqual(editor.pictureBytes(61), beforeResource);
    assert.deepEqual(editor.save(), source);
    editor.ok(editor.w.hwpx_edit_redo());
    assert.deepEqual(editor.save(), saved);
    const reopened = await open(saved);
    try {
      assert.deepEqual(reopened.pictures(), []);
      assert.deepEqual(reopened.save(), saved);
    } finally {
      reopened.w.hwpx_edit_close();
    }
  } finally {
    editor.w.hwpx_edit_close();
  }
});

test('HWPX grouped rectangle deletion retains both nested textboxes and the image bytes', async () => {
  const source = await fixture(
    'shapecontainer-2',
    'b357aab2a9a0cfbe8af671ec46d5bf6865fbb8c3f1a04fb17c89caa6f289b8af',
  );
  const editor = await open(source);
  const { w, ok } = editor;
  try {
    const bytes = editor.pictureBytes(61);
    const texts = (e) => e.textOwners().map((t) => t.drawing_node);
    assert.deepEqual(texts(editor), [94, 122]);
    editor.enable();
    const revision = w.hwpx_edit_history_revision();
    const lease = editor.capture(41);
    ok(editor.remove(lease));
    assert.equal(w.hwpx_edit_history_revision(), revision + 1);
    assert.equal(editor.remove(lease), 0);
    const saved = editor.save();
    ok(w.hwpx_edit_undo());
    assert.deepEqual(editor.save(), source);
    ok(w.hwpx_edit_redo());
    assert.deepEqual(editor.save(), saved);
    const reopened = await open(saved);
    try {
      assert.deepEqual(
        reopened.pictures().map((p) => p.pictureNode),
        [41],
      );
      assert.deepEqual(reopened.pictureBytes(41), bytes);
      assert.deepEqual(texts(reopened), [74, 102]);
      reopened.enable();
      assert.equal(reopened.w.hwpx_edit_drawing_delete_capture(0, 41), 0);
      reopened.ok(reopened.release(reopened.capture(31)));
      assert.deepEqual(reopened.save(), saved);
    } finally {
      reopened.w.hwpx_edit_close();
    }
  } finally {
    w.hwpx_edit_close();
  }
});
