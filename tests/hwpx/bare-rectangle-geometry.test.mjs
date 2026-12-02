import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createHwpxEditor } from '../../js/hwpx-editor.mjs';
import { objectGeometryMessage } from '../../js/object-geometry-edit.mjs';

const path = process.env.HWPJS_TEST_WASM;
const expected = process.env.HWPJS_TEST_WASM_SHA256;
assert(path && /^[a-f0-9]{64}$/u.test(expected ?? ''), 'ExplicitCandidateWasmAndShaRequired');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const wasm = await readFile(path);
assert.equal(sha256(wasm), expected);
const module = await WebAssembly.compile(wasm);

test('HWPX bare rectangle geometry saves one edit while preserving the text box peer', async () => {
  const source = await readFile(
    new URL('../../apps/docs/docs/public/editor/fixtures/shaperect.hwpx', import.meta.url),
  );
  assert.equal(sha256(source), 'f318c22febe4187339347674973d7063e5e9202f322cf4efa932b5f218b6939d');
  const selector = { kind: 'drawing', section: 0, node: 31 };
  const peer = { ...selector, node: 52 };
  const editor = await createHwpxEditor(module);
  try {
    editor.open(source);
    editor.enableHistoryV2();
    const before = editor.objectGeometry(selector);
    const peerFrame = editor.objectGeometry(peer).frame;
    assert.deepEqual(before.editable, { size: true, position: true, inlinePlacement: false });
    const patch = {
      width: before.frame.width + 3000,
      height: before.frame.height + 1000,
      horizontalOffset: before.frame.horizontalOffset + 750,
      verticalOffset: before.frame.verticalOffset + 1500,
    };
    const expectedFrame = { ...before.frame, ...patch };
    const { request } = objectGeometryMessage(before, patch);
    assert.equal(editor.setObjectGeometry(request).application, 'applied');
    assert.deepEqual(editor.objectGeometry(selector).frame, expectedFrame);
    assert.deepEqual(editor.objectGeometry(peer).frame, peerFrame);
    assert.equal(editor.historyStats().undoCount, 1);
    const saved = Buffer.from(editor.save());
    editor.undo();
    assert.deepEqual(Buffer.from(editor.save()), source);
    editor.redo();
    assert.deepEqual(Buffer.from(editor.save()), saved);
    const reopened = await createHwpxEditor(module);
    try {
      reopened.open(saved);
      reopened.enableHistoryV2();
      assert.deepEqual(reopened.objectGeometry(selector).frame, expectedFrame);
      assert.deepEqual(reopened.objectGeometry(peer).frame, peerFrame);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});
