// Actual Surface with synthetic renderer and Core ports; not browser pixels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createCanvasSurface } from '../src/surface.ts';
import { formattingFixture } from './multirange-formatting-fixture.mjs';

test('cell property query rechecks the observed state, the ID and the lease', async () => {
  const f = formattingFixture();
  const surface = createCanvasSurface({ root: f.root, editor: f.editor });
  try {
    assert.equal(surface.canEditCellProperties(0, 82), true);
    for (const value of [-1, -0, 1.2, NaN, Infinity, 0x100000000])
      assert.equal(surface.canEditCellProperties(0, value), false);
    const read = f.editor.getEditorState;
    const state = read();
    f.editor.getEditorState = () => ({ ...state, stateVersion: state.stateVersion + 1 });
    assert.equal(surface.canEditCellProperties(0, 82), false);
    f.editor.getEditorState = read;
    assert.equal(surface.canEditCellProperties(0, 82), true);
  } finally {
    await surface.dispose();
  }
  assert.equal(surface.canEditCellProperties(0, 82), false);
});
