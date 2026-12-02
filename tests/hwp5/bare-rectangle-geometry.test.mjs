import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { objectGeometryMessage } from '../../js/object-geometry-edit.mjs';

const path = process.env.HWPJS_TEST_WASM;
const expected = process.env.HWPJS_TEST_WASM_SHA256;
assert(path && /^[a-f0-9]{64}$/u.test(expected ?? ''), 'ExplicitCandidateWasmAndShaRequired');
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const wasm = await readFile(path);
assert.equal(sha256(wasm), expected);
const module = await WebAssembly.compile(wasm);

test('HWP5 bare rectangle geometry saves one edit while preserving the text box peer', async () => {
  const source = await readFile(
    new URL('../../apps/docs/docs/public/editor/fixtures/shaperect.hwp', import.meta.url),
  );
  assert.equal(sha256(source), '9367596c9285485306ac6dbec33ebf48700c06398554076431b57f0c82f6baef');
  const selector = { kind: 'drawing', section: 0, node: 13 };
  const peer = { ...selector, node: 16 };
  const editor = await createExperimentalHwp5Editor(module, source);
  try {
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
    assert.throws(() => editor.save(), /LayoutReflowRequired/u);
    const saved = Buffer.from(editor.save({ allowStaleLayout: true }).bytes);
    editor.undo();
    assert.deepEqual(Buffer.from(editor.save().bytes), source);
    editor.redo();
    assert.deepEqual(Buffer.from(editor.save({ allowStaleLayout: true }).bytes), saved);
    const reopened = await createExperimentalHwp5Editor(module, saved);
    try {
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
