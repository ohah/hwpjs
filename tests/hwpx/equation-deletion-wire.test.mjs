import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { createHwpxEquationDeletionApi } from '../../js/hwpx-equation-deletion.mjs';
import { createStandaloneObjectDeletionCommands } from '../../web/preview/hwpx-picture-deletion-commands.mjs';
import { checkedHwpxEquationDeletionTarget } from '../../js/hwpx-equation-deletion.mjs';
import { matchesHwpxEquationDeletionProjection } from '../../packages/core/src/commands/hwpx-equation-deletion.ts';

const target = { kind: 'equation', section: 0, equationNode: 9 };
const lease = { schemaVersion: 1, leaseKey: '7' };
function fixture(status) {
  const decoder = new TextDecoder();
  const bytes = new TextEncoder().encode(JSON.stringify(lease));
  const buffers = [];
  const calls = [];
  let revision = 1;
  const editor = {
    historyRevision: () => revision,
    ...createHwpxEquationDeletionApi({
      wasm: {
        hwpx_edit_equation_delete_version: () => 1,
        hwpx_edit_equation_delete_capture(section, picture) {
          assert.deepEqual([section, picture], [0, 9]);
          return 1;
        },
        hwpx_edit_delete_equation(ptr, len) {
          assert.equal(len, buffers[ptr].length);
          calls.push(['apply', JSON.parse(decoder.decode(buffers[ptr]))]);
          return status;
        },
        hwpx_edit_equation_delete_release(ptr, len) {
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
    'Equation',
    checkedHwpxEquationDeletionTarget,
  );
  return { editor, commands, calls, supersede: () => revision++ };
}

test('equation delete requires the bound lease, consumes once and rejects undocumented no-op', () => {
  for (const [status, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unknown'],
    [3, 'unknown'],
  ]) {
    const f = fixture(status);
    assert.throws(() => f.commands.apply(target), /StaleHwpxEquationDeletionCapture/);
    assert.throws(
      () => f.commands.capture({ ...target, kind: 'chart' }),
      /InvalidHwpxEquationDeletionTarget/,
    );
    const capture = f.commands.capture(target);
    assert.deepEqual(capture, { lease, target, captureRevision: 1 });
    assert.equal(f.commands.apply(lease.leaseKey).application, application);
    assert.throws(() => f.commands.apply(lease.leaseKey), /StaleHwpxEquationDeletionCapture/);
    assert.deepEqual(f.calls, [['apply', lease]]);
  }
});

test('stale History and wrong lease release do not dispatch a deletion', () => {
  const f = fixture(1);
  const captured = f.commands.capture(target);
  f.commands.release('8');
  f.supersede();
  assert.throws(
    () => f.commands.apply(captured.lease.leaseKey),
    /StaleHwpxEquationDeletionCapture/,
  );
  assert.deepEqual(f.calls, [['release', lease]]);
  const old = createHwpxEquationDeletionApi({
    wasm: { hwpx_edit_equation_delete_version: () => 1 },
    memory: {},
    check() {},
  });
  assert.equal(old.hwpxEquationDeletionVersion(), 0);
});

test('Core rejects all raw equation deletion messages through public experimental and read routes', async () => {
  const editor = createEditor({
    runtimeFactory: () => assert.fail('No runtime should be created'),
  });
  try {
    for (const kind of [
      'hwpx-equation-delete-capture',
      'hwpx-equation-delete-apply',
      'hwpx-equation-delete-release',
    ]) {
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
    await assert.rejects(editor.applyHwpxEquationDeletion({}), /StaleHwpxEquationDeletionCapture/);
  } finally {
    await editor.dispose();
  }
});

test('equation requires a unique projected physical owner at a live object marker', () => {
  const equation = { node: target.equationNode, unit: 1 };
  const host = { section: target.section, text: 'a\ufffc', equations: [equation] };
  const match = (paragraphs) => matchesHwpxEquationDeletionProjection({ paragraphs }, target);
  assert.equal(match([host]), true);
  assert.equal(match([{ ...host, section: target.section + 1 }, host]), true);
  assert.equal(match([host, host]), false);
  assert.equal(match([{ ...host, text: 'ab' }]), false);
  assert.equal(match([{ ...host, equations: [{ ...equation, unit: -1 }] }]), false);
  assert.equal(
    match([{ ...host, equations: [{ ...equation, node: target.equationNode + 1 }] }]),
    false,
  );
});
