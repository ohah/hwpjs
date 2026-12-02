import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createHwp5DrawingDeletionApi } from '../../js/hwpx-drawing-deletion.mjs';
import { createStandaloneObjectDeletionCommands } from '../../web/preview/hwpx-picture-deletion-commands.mjs';
import { checkedHwpxDrawingDeletionTarget } from '../../js/hwpx-drawing-deletion.mjs';
import { matchesHwp5DrawingDeletionProjection } from '../../packages/core/src/commands/hwpx-drawing-deletion.ts';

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
    ...createHwp5DrawingDeletionApi({
      wasm: {
        hwp5_edit_drawing_delete_version: () => 1,
        hwp5_edit_drawing_delete_capture(section, picture) {
          assert.deepEqual([section, picture], [0, 9]);
          return 1;
        },
        hwp5_edit_delete_drawing(ptr, len) {
          assert.equal(len, buffers[ptr].length);
          calls.push(['apply', JSON.parse(decoder.decode(buffers[ptr]))]);
          return status;
        },
        hwp5_edit_drawing_delete_release(ptr, len) {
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
  const commands = createStandaloneObjectDeletionCommands(
    () => editor,
    () => true,
    'hwp5',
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
    assert.throws(() => f.commands.apply(target), /StaleHwp5DrawingDeletionCapture/);
    assert.throws(
      () => f.commands.capture({ ...target, kind: 'chart' }),
      /InvalidHwpxDrawingDeletionTarget/,
    );
    const capture = f.commands.capture(target);
    assert.deepEqual(capture, { lease, target, captureRevision: 1 });
    assert.equal(f.commands.apply(lease.leaseKey).application, application);
    assert.throws(() => f.commands.apply(lease.leaseKey), /StaleHwp5DrawingDeletionCapture/);
    assert.deepEqual(f.calls, [['apply', lease]]);
  }
});

test('stale History and wrong lease release do not dispatch a deletion', () => {
  const f = fixture(1);
  const captured = f.commands.capture(target);
  f.commands.release('8');
  f.supersede();
  assert.throws(() => f.commands.apply(captured.lease.leaseKey), /StaleHwp5DrawingDeletionCapture/);
  assert.deepEqual(f.calls, [['release', lease]]);
  const old = createHwp5DrawingDeletionApi({
    wasm: { hwp5_edit_drawing_delete_version: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(old.hwp5DrawingDeletionVersion(), 0);
});

test('Core rejects all raw drawing deletion messages through public experimental and read routes', async () => {
  const editor = createEditor({
    runtimeFactory: () => assert.fail('No runtime should be created'),
  });
  try {
    for (const kind of [
      'hwp5-drawing-delete-capture',
      'hwp5-drawing-delete-apply',
      'hwp5-drawing-delete-release',
    ]) {
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
    await assert.rejects(editor.applyHwp5DrawingDeletion({}), /StaleHwp5DrawingDeletionCapture/);
  } finally {
    await editor.dispose();
  }
});

test('HWP5 drawing projection requires one current $rec root and its rendered component', () => {
  const component = target.drawingNode;
  const control = component - 1;
  const row = {
    section: 0,
    drawingNode: component,
    controlNode: control,
    source: { group_context: null },
  };
  const root = {
    section: 0,
    componentNode: component,
    controlNode: control,
    source: { kind_id: 0x24726563, component_node: component, control_node: control },
    anchor: { component_node: component, control_node: control },
  };
  assert.equal(matchesHwp5DrawingDeletionProjection([row], [root], target), true);
  assert.equal(
    matchesHwp5DrawingDeletionProjection([row], [root], { ...target, drawingNode: control }),
    false,
  );
  assert.equal(matchesHwp5DrawingDeletionProjection([row, row], [root], target), false);
  assert.equal(matchesHwp5DrawingDeletionProjection([row], [root, root], target), false);
  assert.equal(
    matchesHwp5DrawingDeletionProjection(
      [{ ...row, source: { group_context: {} } }],
      [root],
      target,
    ),
    false,
  );
  assert.equal(
    matchesHwp5DrawingDeletionProjection(
      [row],
      [{ ...root, source: { ...root.source, kind_id: 0 } }],
      target,
    ),
    false,
  );
  assert.equal(
    matchesHwp5DrawingDeletionProjection(
      [row],
      [{ ...root, anchor: { ...root.anchor, control_node: 7 } }],
      target,
    ),
    false,
  );
});

test('HWP5 line and ellipse deletion bind standalone component records to the root', () => {
  const { section, drawingNode } = target;
  const control = drawingNode - 1;
  const root = (kind_id) => ({
    section,
    componentNode: drawingNode,
    controlNode: control,
    source: { kind_id, component_node: drawingNode, control_node: control },
    anchor: { component_node: drawingNode, control_node: control },
  });
  const lineNode = drawingNode + 1;
  const line = {
    section,
    anchorNode: drawingNode,
    lineNode,
    state: 'located',
    rawSource: { component_node: drawingNode, owner_node: control, line_node: lineNode },
  };
  const lineRoot = root(0x246c696e);
  assert.equal(
    matchesHwp5DrawingDeletionProjection(undefined, [lineRoot], target, { lines: [line] }),
    true,
  );
  for (const lines of [
    [line, line],
    [{ ...line, groupContext: {} }],
    [{ ...line, rawSource: { ...line.rawSource, owner_node: control - 1 } }],
  ]) {
    assert.equal(
      matchesHwp5DrawingDeletionProjection(undefined, [lineRoot], target, { lines }),
      false,
    );
  }
  const ellipseRoot = root(0x24656c6c);
  const component = {
    section,
    component_node: drawingNode,
    owner_node: control,
    kind_id: 0x24656c6c,
    second_id: 0x24656c6c,
  };
  assert.equal(
    matchesHwp5DrawingDeletionProjection(undefined, [ellipseRoot], target, {
      hwp5DrawingComponents: [component],
    }),
    true,
  );
  for (const hwp5DrawingComponents of [
    [],
    [component, component],
    [{ ...component, second_id: null }],
    [{ ...component, owner_node: control - 1 }],
  ]) {
    assert.equal(
      matchesHwp5DrawingDeletionProjection(undefined, [ellipseRoot], target, {
        hwp5DrawingComponents,
      }),
      false,
    );
  }
});

test('HWP5 group deletion requires the anchored direct double-id container', () => {
  const { section, drawingNode: componentNode } = target;
  const controlNode = componentNode - 1;
  const kind = 0x24636f6e;
  const binding = { section, hostParagraph: 0, anchorUnit: 0 };
  const component = {
    component_node: componentNode,
    owner_node: controlNode,
    kind_id: kind,
    second_id: kind,
  };
  const root = {
    ...binding,
    componentNode,
    controlNode,
    source: { kind_id: kind, component_node: componentNode, control_node: controlNode },
    anchor: { component_node: componentNode, control_node: controlNode },
  };
  const source = { container_node: componentNode, group_context: null, component };
  const group = { ...binding, containerNode: componentNode, source };
  const match = (containers, roots = [root]) =>
    matchesHwp5DrawingDeletionProjection(undefined, roots, target, { containers });
  assert.equal(match([group]), true);
  assert.equal(match([{ ...group, section: section + 1 }, group]), true);
  assert.equal(match([group], []), false);
  assert.equal(match([group], [root, root]), false);
  for (const containers of [
    [group, group],
    [{ ...group, hostParagraph: 1 }],
    [{ ...group, anchorUnit: undefined }],
    [{ ...group, anchorUnit: 1 }],
    [{ ...group, source: { ...source, container_node: componentNode + 1 } }],
    [{ ...group, source: { ...source, group_context: { root_anchor: componentNode - 2 } } }],
    [{ ...group, source: { ...source, component: { ...component, second_id: null } } }],
    [{ ...group, source: { ...source, component: { ...component, owner_node: controlNode - 1 } } }],
  ])
    assert.equal(match(containers), false);
});

test('HWP5 polygon deletion requires matching standalone shape and paint inventory', () => {
  const { section, drawingNode } = target;
  const controlNode = drawingNode - 1;
  const kind = 0x24706f6c;
  const binding = { section, controlNode, hostParagraph: 0, anchorUnit: 2 };
  const root = {
    ...binding,
    componentNode: drawingNode,
    source: { kind_id: kind, component_node: drawingNode, control_node: controlNode },
    anchor: { component_node: drawingNode, control_node: controlNode },
  };
  const component = {
    section,
    component_node: drawingNode,
    owner_node: controlNode,
    kind_id: kind,
    second_id: kind,
  };
  const source = { hwp5Polygon: true, group_context: null };
  const polygon = { ...binding, drawingNode, anchorNode: drawingNode, source };
  const match = (polygons, hwp5DrawingComponents = [component]) =>
    matchesHwp5DrawingDeletionProjection(undefined, [root], target, {
      polygons,
      hwp5DrawingComponents,
    });
  assert.equal(match([polygon]), true);
  assert.equal(match([polygon], [{ ...component, second_id: null }]), false);
  assert.equal(match([polygon, polygon]), false);
  assert.equal(match([{ ...polygon, anchorUnit: 3 }]), false);
  assert.equal(match([{ ...polygon, source: { ...source, group_context: {} } }]), false);
});
