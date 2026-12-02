import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesHwp5PictureDeletionProjection } from '../../packages/core/src/commands/hwpx-picture-deletion.ts';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createHwp5PictureDeletionApi } from '../../js/hwpx-picture-deletion.mjs';
import { createHwpxPictureDeletionCommands } from '../../web/preview/hwpx-picture-deletion-commands.mjs';

const target = { kind: 'picture', section: 0, pictureNode: 9 };
const lease = { schemaVersion: 1, leaseKey: '7' };
function fixture(status) {
  const decoder = new TextDecoder();
  const bytes = new TextEncoder().encode(JSON.stringify(lease));
  const buffers = [];
  const calls = [];
  let revision = 1;
  const editor = {
    historyRevision: () => revision,
    ...createHwp5PictureDeletionApi({
      wasm: {
        hwp5_edit_picture_delete_version: () => 1,
        hwp5_edit_picture_delete_capture(section, picture) {
          assert.deepEqual([section, picture], [0, 9]);
          return 1;
        },
        hwp5_edit_delete_picture(ptr, len) {
          assert.equal(len, buffers[ptr].length);
          calls.push(['apply', JSON.parse(decoder.decode(buffers[ptr]))]);
          return status;
        },
        hwp5_edit_picture_delete_release(ptr, len) {
          assert.equal(len, buffers[ptr].length);
          calls.push(['release', JSON.parse(decoder.decode(buffers[ptr]))]);
          return 1;
        },
        hwp5_edit_output_len: () => bytes.length,
        hwp5_edit_output_ptr: () => 0,
        hwp5_edit_output_free() {},
      },
      memory: {
        copy: () => bytes,
        error: () => Error('PictureDeleteNativeRefusal'),
        withBytes: (data, call) => call(buffers.push(data) - 1, data.length),
      },
      check() {},
    }),
  };
  const commands = createHwpxPictureDeletionCommands(
    () => editor,
    () => true,
    'hwp5',
  );
  return { editor, commands, calls, supersede: () => revision++ };
}

test('picture delete requires the bound lease, consumes once and rejects undocumented no-op', () => {
  for (const [status, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unknown'],
    [3, 'unknown'],
  ]) {
    const f = fixture(status);
    assert.throws(() => f.commands.apply(target), /StaleHwpxPictureDeletionCapture/);
    assert.throws(
      () => f.commands.capture({ ...target, kind: 'chart' }),
      /InvalidHwpxPictureDeletionWire/,
    );
    const capture = f.commands.capture(target);
    assert.deepEqual(capture, { lease, target, captureRevision: 1 });
    assert.equal(f.commands.apply(lease.leaseKey).application, application);
    assert.throws(() => f.commands.apply(lease.leaseKey), /StaleHwpxPictureDeletionCapture/);
    assert.deepEqual(f.calls, [['apply', lease]]);
  }
});

test('stale History and wrong lease release do not dispatch a deletion', () => {
  const f = fixture(1);
  const captured = f.commands.capture(target);
  f.commands.release('8');
  f.supersede();
  assert.throws(() => f.commands.apply(captured.lease.leaseKey), /StaleHwpxPictureDeletionCapture/);
  assert.deepEqual(f.calls, [['release', lease]]);
  const old = createHwp5PictureDeletionApi({
    wasm: { hwp5_edit_picture_delete_version: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(old.hwp5PictureDeletionVersion(), 0);
});

test('Core rejects all raw picture deletion messages through public experimental and read routes', async () => {
  const editor = createEditor({
    runtimeFactory: () => assert.fail('No runtime should be created'),
  });
  try {
    for (const kind of [
      'hwp5-picture-delete-capture',
      'hwp5-picture-delete-apply',
      'hwp5-picture-delete-release',
    ]) {
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
    await assert.rejects(editor.applyHwp5PictureDeletion({}), /StaleHwpxPictureDeletionCapture/);
  } finally {
    await editor.dispose();
  }
});

test('HWP5 picture selection requires one physical leaf and its current component mapping', () => {
  const row = {
    section: 0,
    pictureNode: 8,
    recordNode: 9,
    source: { component_node: 8, picture_node: 9 },
  };
  assert.equal(matchesHwp5PictureDeletionProjection([row], target), true);
  assert.equal(matchesHwp5PictureDeletionProjection([row], { ...target, pictureNode: 8 }), false);
  assert.equal(
    matchesHwp5PictureDeletionProjection([row, { ...row, source: null }], target),
    false,
  );
  assert.equal(
    matchesHwp5PictureDeletionProjection(
      [{ ...row, source: { ...row.source, component_node: 7 } }],
      target,
    ),
    false,
  );
  assert.equal(
    matchesHwp5PictureDeletionProjection(
      [{ ...row, source: { ...row.source, picture_node: 7 } }],
      target,
    ),
    false,
  );
});
