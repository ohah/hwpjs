import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import { matchesHwpxTextboxInnerInsetsProjection } from '../../packages/core/src/commands/hwpx-textbox-inner-insets.ts';
import {
  createHwpxTextboxInnerInsetsApi,
  checkedHwpxTextboxInnerInsetsChange,
} from '../../js/hwpx-textbox-inner-insets.mjs';

const target = { kind: 'drawing', section: 0, drawingNode: 52 };
const margins = { left: 10, right: 20, top: 30, bottom: 40 };
const next = { ...margins, left: 15 };
const raw = { schemaVersion: 1, leaseKey: '19', margins, width: 100, height: 120 };
const input = { expected: margins, margins: next };
const stale = /StaleHwpxTextboxInnerInsetsCapture/;
function harness(code) {
  const bytes = new TextEncoder().encode(JSON.stringify(raw));
  let payload,
    writes = [],
    releases = [],
    freed = 0;
  const memory = {
    copy: () => bytes,
    error: () => Error('NativeTextboxRefused'),
    withBytes(data, body) {
      payload = JSON.parse(new TextDecoder().decode(data));
      return body(0, data.length);
    },
  };
  const api = createHwpxTextboxInnerInsetsApi({
    check() {},
    memory,
    wasm: {
      hwpx_edit_textbox_inner_insets_version: () => 1,
      hwpx_edit_textbox_inner_insets_capture(section, node) {
        assert.deepEqual([section, node], [0, 52]);
        return 1;
      },
      hwpx_edit_output_len: () => bytes.length,
      hwpx_edit_output_ptr: () => 0,
      hwpx_edit_output_free() {
        freed++;
      },
      hwpx_edit_set_textbox_inner_insets(ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len > 0);
        writes.push(payload);
        return code;
      },
      hwpx_edit_textbox_inner_insets_release(ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len > 0);
        releases.push(payload);
        return 1;
      },
    },
  });
  return { api, writes, releases, freed: () => freed };
}
test('textbox inner insets consume independent one-shot leases and propagate Native outcomes', () => {
  for (const [code, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unapplied'],
    [3, 'unknown'],
  ]) {
    const h = harness(code);
    assert.equal(h.api.hwpxTextboxInnerInsetsVersion(), 1);
    const receipt = h.api.captureHwpxTextboxInnerInsets(target);
    assert.deepEqual(receipt, raw);
    assert.equal(h.freed(), 1);
    assert.throws(() => h.api.applyHwpxTextboxInnerInsets('20', input), stale);
    const out = h.api.applyHwpxTextboxInnerInsets(
      '19',
      code === 2 ? { expected: margins, margins } : input,
    );
    assert.equal(out.application, application);
    assert.equal(out.nativeCode, code);
    assert.deepEqual(h.writes, [
      { schemaVersion: 1, leaseKey: '19', expected: margins, margins: code === 2 ? margins : next },
    ]);
    assert.equal(h.api.releaseHwpxTextboxInnerInsets('19'), false);
    assert.throws(() => h.api.applyHwpxTextboxInnerInsets('19', input), stale);
  }
  const old = createHwpxTextboxInnerInsetsApi({ wasm: {}, memory: {}, check() {} });
  assert.equal(old.hwpxTextboxInnerInsetsVersion(), 0);
  assert.throws(
    () => old.captureHwpxTextboxInnerInsets(target),
    /HwpxTextboxInnerInsetsUnavailable/,
  );
});
test('inset validation pins the exact source and rejects collapsed and oversized usable frames', () => {
  assert.deepEqual(checkedHwpxTextboxInnerInsetsChange(input, raw), input);
  for (const draft of [
    { expected: next, margins: next },
    { expected: margins, margins: { ...margins, left: 80 } },
    { expected: margins, margins: { ...margins, bottom: 0xffffffff, top: 0xffffffff } },
    { expected: margins, margins: { ...margins, top: -0 } },
    {
      expected: margins,
      margins: {
        ...margins,
        get top() {
          return assert.fail('must not run getter');
        },
      },
    },
  ])
    assert.throws(() => checkedHwpxTextboxInnerInsetsChange(draft, raw), /Invalid|Stale/);
  const h = harness(1);
  h.api.captureHwpxTextboxInnerInsets(target);
  assert.equal(h.api.releaseHwpxTextboxInnerInsets('20'), false);
  assert.equal(h.api.releaseHwpxTextboxInnerInsets('19'), true);
  assert.deepEqual(h.releases, [{ schemaVersion: 1, leaseKey: '19' }]);
});
test('Core pins exactly one standalone projected textbox and blocks private raw requests', async () => {
  const binding = { section: 0, drawingNode: 52, hostParagraph: 0, anchorUnit: 1 };
  const row = { ...binding, anchorNode: 52, source: { group_context: null } };
  const drawing = { ...binding, source: { group_context: null, drawing_node: 52, text: {} } };
  const match = (rectangles, drawings = [drawing]) =>
    matchesHwpxTextboxInnerInsetsProjection({ rectangles, drawings }, target);
  assert.equal(match([row]), true);
  assert.equal(match([row, row]), false);
  assert.equal(match([row], []), false);
  assert.equal(match([row], [drawing, drawing]), false);
  assert.equal(match([row], [{ ...drawing, source: { ...drawing.source, text: null } }]), false);
  assert.equal(
    match([row], [{ ...drawing, source: { ...drawing.source, drawing_node: 53 } }]),
    false,
  );
  assert.equal(match([row], [{ ...drawing, anchorUnit: 2 }]), false);
  assert.equal(match([{ ...row, source: { group_context: {} } }]), false);
  assert.equal(match([{ ...row, anchorNode: 20 }]), false);
  const editor = createEditor({ runtimeFactory: () => assert.fail('no runtime') });
  try {
    for (const suffix of ['capture', 'apply', 'release']) {
      const kind = 'hwpx-textbox-inner-insets-' + suffix;
      assert.throws(
        () => editor.requestExperimental({ kind, target }, { mutation: true }),
        /UseTypedEditorOperation/,
      );
      await assert.rejects(editor.readResource({ kind, target }), /UseTypedEditorOperation/);
    }
  } finally {
    await editor.dispose();
  }
});
