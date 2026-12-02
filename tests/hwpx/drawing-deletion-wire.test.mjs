import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createHwpxDrawingDeletionApi } from '../../js/hwpx-drawing-deletion.mjs';
import { createStandaloneObjectDeletionCommands } from '../../web/preview/hwpx-picture-deletion-commands.mjs';
import { checkedHwpxDrawingDeletionTarget } from '../../js/hwpx-drawing-deletion.mjs';
import { matchesHwpxDrawingDeletionProjection } from '../../packages/core/src/commands/hwpx-drawing-deletion.ts';

const target = { kind: 'drawing', section: 0, drawingNode: 9 };
const lease = { schemaVersion: 1, leaseKey: '7' };
function fixture(status) {
  const decoder = new TextDecoder();
  const bytes = new TextEncoder().encode(JSON.stringify(lease));
  const buffers = [];
  const calls = [];
  let revision = 1;
  const editor = {
    historyRevision: () => revision,
    ...createHwpxDrawingDeletionApi({
      wasm: {
        hwpx_edit_drawing_delete_version: () => 1,
        hwpx_edit_drawing_delete_capture(section, picture) {
          assert.deepEqual([section, picture], [0, 9]);
          return 1;
        },
        hwpx_edit_delete_drawing(ptr, len) {
          assert.equal(len, buffers[ptr].length);
          calls.push(['apply', JSON.parse(decoder.decode(buffers[ptr]))]);
          return status;
        },
        hwpx_edit_drawing_delete_release(ptr, len) {
          assert.equal(len, buffers[ptr].length);
          calls.push(['release', JSON.parse(decoder.decode(buffers[ptr]))]);
          return 1;
        },
        hwpx_edit_output_len: () => bytes.length,
        hwpx_edit_output_ptr: () => 0,
        hwpx_edit_output_free() {},
      },
      memory: {
        copy: () => bytes,
        error: () => Error('PictureDeleteNativeRefusal'),
        withBytes: (data, call) => call(buffers.push(data) - 1, data.length),
      },
      check() {},
    }),
  };
  const commands = createStandaloneObjectDeletionCommands(
    () => editor,
    () => true,
    'hwpx',
    'Drawing',
    checkedHwpxDrawingDeletionTarget,
  );
  return { editor, commands, calls, supersede: () => revision++ };
}

test('drawing delete requires the bound lease, consumes once and rejects undocumented no-op', () => {
  for (const [status, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unknown'],
    [3, 'unknown'],
  ]) {
    const f = fixture(status);
    assert.throws(() => f.commands.apply(target), /StaleHwpxDrawingDeletionCapture/);
    assert.throws(
      () => f.commands.capture({ ...target, kind: 'chart' }),
      /InvalidHwpxDrawingDeletionTarget/,
    );
    const capture = f.commands.capture(target);
    assert.deepEqual(capture, { lease, target, captureRevision: 1 });
    assert.equal(f.commands.apply(lease.leaseKey).application, application);
    assert.throws(() => f.commands.apply(lease.leaseKey), /StaleHwpxDrawingDeletionCapture/);
    assert.deepEqual(f.calls, [['apply', lease]]);
  }
});

test('stale History and wrong lease release do not dispatch a deletion', () => {
  const f = fixture(1);
  const captured = f.commands.capture(target);
  f.commands.release('8');
  f.supersede();
  assert.throws(() => f.commands.apply(captured.lease.leaseKey), /StaleHwpxDrawingDeletionCapture/);
  assert.deepEqual(f.calls, [['release', lease]]);
  const old = createHwpxDrawingDeletionApi({
    wasm: { hwpx_edit_drawing_delete_version: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(old.hwpxDrawingDeletionVersion(), 0);
});

test('Core rejects all raw drawing deletion messages through public experimental and read routes', async () => {
  const editor = createEditor({
    runtimeFactory: () => assert.fail('No runtime should be created'),
  });
  try {
    for (const kind of [
      'hwpx-drawing-delete-capture',
      'hwpx-drawing-delete-apply',
      'hwpx-drawing-delete-release',
    ]) {
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
    await assert.rejects(editor.applyHwpxDrawingDeletion({}), /StaleHwpxDrawingDeletionCapture/);
  } finally {
    await editor.dispose();
  }
});

test('drawing projection accepts only a unique standalone rectangle owner', () => {
  const row = {
    section: target.section,
    drawingNode: target.drawingNode,
    anchorNode: target.drawingNode,
    source: { group_context: null },
  };
  assert.equal(matchesHwpxDrawingDeletionProjection({ rectangles: [row] }, target), true);
  assert.equal(matchesHwpxDrawingDeletionProjection({ rectangles: [row, row] }, target), false);
  assert.equal(
    matchesHwpxDrawingDeletionProjection({ rectangles: [{ ...row, anchorNode: 1 }] }, target),
    false,
  );
  assert.equal(
    matchesHwpxDrawingDeletionProjection(
      { rectangles: [{ ...row, source: { group_context: { root_anchor: 1 } } }] },
      target,
    ),
    false,
  );
  assert.equal(
    matchesHwpxDrawingDeletionProjection({ rectangles: [{ ...row, source: {} }] }, target),
    false,
  );
});

test('drawing projection requires one direct located line or one full standalone ellipse', () => {
  const { section, drawingNode } = target;
  const line = { section, lineNode: drawingNode, anchorNode: drawingNode, state: 'located' };
  const source = {
    node: drawingNode,
    owner: { anchor_node: drawingNode },
    common: { group_context: null },
    geometry: { has_arc_properties: '0', arc_type: 'NORMAL' },
  };
  const ellipse = { section, source };
  for (const content of [
    { lines: [line] },
    { lines: [{ ...line, state: 'reference_located' }] },
    { ellipses: [ellipse] },
    { lines: [{ ...line, section: section + 1 }], ellipses: [ellipse] },
  ]) {
    assert.equal(matchesHwpxDrawingDeletionProjection(content, target), true);
  }
  for (const content of [
    { lines: [line, line] },
    { lines: [line], ellipses: [ellipse] },
    { lines: [{ ...line, anchorNode: drawingNode + 1 }] },
    { lines: [{ ...line, groupContext: {} }] },
    { lines: [{ ...line, state: 'unavailable' }] },
    { ellipses: [{ ...ellipse, source: { ...source, owner: { anchor_node: drawingNode + 1 } } }] },
    { ellipses: [{ ...ellipse, source: { ...source, common: {} } }] },
    {
      ellipses: [
        { ...ellipse, source: { ...source, geometry: { ...source.geometry, arc_type: 'PIE' } } },
      ],
    },
    {
      ellipses: [
        {
          ...ellipse,
          source: { ...source, geometry: { ...source.geometry, has_arc_properties: '1' } },
        },
      ],
    },
  ]) {
    assert.equal(matchesHwpxDrawingDeletionProjection(content, target), false);
  }
});

test('drawing projection accepts only an unambiguous anchored group root', () => {
  const { section, drawingNode } = target;
  const root = {
    section,
    containerNode: drawingNode,
    hostParagraph: 0,
    anchorUnit: 0,
    source: { container_node: drawingNode, group_context: null },
  };
  const match = (containers, rectangles) =>
    matchesHwpxDrawingDeletionProjection({ containers, rectangles }, target);
  assert.equal(match([root]), true);
  assert.equal(match([{ ...root, section: section + 1 }, root]), true);
  for (const containers of [
    [root, root],
    [{ ...root, source: { ...root.source, container_node: drawingNode + 1 } }],
    [{ ...root, source: { ...root.source, group_context: { root_anchor: drawingNode - 1 } } }],
    [{ ...root, source: { container_node: drawingNode } }],
    [{ ...root, hostParagraph: undefined }],
    [{ ...root, anchorUnit: -1 }],
    [{ ...root, anchorUnit: 0.5 }],
  ]) {
    assert.equal(match(containers), false);
  }
  assert.equal(match([root], [{ section, drawingNode }]), false);
});
