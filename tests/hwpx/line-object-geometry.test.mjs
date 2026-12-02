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

function lineAt(editor, anchorUnit) {
  const matches = editor
    .lineNodes(0)
    .map((node) => editor.lineDisplay(0, node))
    .filter((line) => line.paragraph === 1 && line.anchorUnit === anchorUnit);
  assert.equal(matches.length, 1);
  const line = matches[0];
  assert.equal(line.anchorNode, line.lineNode);
  return line;
}

function bounds(line) {
  const [[x0, y0], [x1, y1]] = line.endpoints;
  return [Math.min(x0, x1), Math.min(y0, y1), Math.abs(x0 - x1), Math.abs(y0 - y1)];
}

test('HWPX line size and position preserve its painted origin and the other line', async () => {
  const source = await readFile(
    new URL('../../apps/docs/docs/public/editor/fixtures/shapeline.hwpx', import.meta.url),
  );
  assert.equal(sha256(source), 'fe9116d11f11581ec26ab1b9331b4bc8f4d6f4937469e8fbc9b73249b3d417b8');
  const editor = await createHwpxEditor(module);
  try {
    editor.open(source);
    editor.enableHistoryV2();
    const selected = lineAt(editor, 0);
    const peer = lineAt(editor, 1);
    const before = editor.objectGeometry({ kind: 'drawing', section: 0, node: selected.lineNode });
    assert.deepEqual(before.editable, { size: true, position: true, inlinePlacement: false });
    const patch = {
      width: 3200,
      height: 1600,
      horizontalOffset: before.frame.horizontalOffset + 750,
      verticalOffset: before.frame.verticalOffset + 1500,
    };
    const { request } = objectGeometryMessage(before, patch);
    assert.equal(editor.setObjectGeometry(request).application, 'applied');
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
      const after = lineAt(reopened, 0);
      const frame = reopened.objectGeometry({ kind: 'drawing', section: 0, node: after.lineNode });
      assert.deepEqual(frame.frame, { ...before.frame, ...patch });
      const [left, top] = bounds(selected);
      const expectedBounds = [left, top, patch.width, patch.height];
      for (const [index, value] of bounds(after).entries()) {
        assert(Math.abs(value - expectedBounds[index]) < 1e-6);
      }
      assert.deepEqual(after.stroke, selected.stroke);
      assert.deepEqual(lineAt(reopened, 1).endpoints, peer.endpoints);
      assert.deepEqual(lineAt(reopened, 1).stroke, peer.stroke);
    } finally {
      reopened.close();
    }
  } finally {
    editor.close();
  }
});
