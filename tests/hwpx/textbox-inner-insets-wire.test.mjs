import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import {
  matchesHwpxTextboxInnerInsetsProjection,
  matchesHwp5TextboxInnerInsetsProjection,
} from '../../packages/core/src/commands/hwpx-textbox-inner-insets.ts';
import {
  createHwpxTextboxInnerInsetsApi,
  createHwp5TextboxInnerInsetsApi,
  checkedHwpxTextboxInnerInsetsChange,
} from '../../js/hwpx-textbox-inner-insets.mjs';

const target = { kind: 'drawing', section: 0, drawingNode: 52 };
const margins = { left: 10, right: 20, top: 30, bottom: 40 };
const next = { ...margins, left: 15 };
const raw = { schemaVersion: 1, leaseKey: '19', margins, width: 100, height: 120 };
const input = { expected: margins, margins: next };
const stale = /StaleHwpxTextboxInnerInsetsCapture/;
function harness(code, format = 'hwpx') {
  const prefix = format + '_edit_';
  const create =
    format === 'hwpx' ? createHwpxTextboxInnerInsetsApi : createHwp5TextboxInnerInsetsApi;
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
  const api = create({
    check() {},
    memory,
    wasm: {
      [prefix + 'textbox_inner_insets_version']: () => 1,
      [prefix + 'textbox_inner_insets_capture'](section, node) {
        assert.deepEqual([section, node], [0, 52]);
        return 1;
      },
      [prefix + 'output_len']: () => bytes.length,
      [prefix + 'output_ptr']: () => 0,
      [prefix + 'output_free']() {
        freed++;
      },
      [prefix + 'set_textbox_inner_insets'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len > 0);
        writes.push(payload);
        return code;
      },
      [prefix + 'textbox_inner_insets_release'](ptr, len) {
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

test('HWP5 inner insets use an independent ABI and reject signed-field overflow', () => {
  const h = harness(1, 'hwp5');
  assert.equal(h.api.hwp5TextboxInnerInsetsVersion(), 1);
  assert.deepEqual(h.api.captureHwp5TextboxInnerInsets(target), raw);
  assert.equal(h.api.applyHwp5TextboxInnerInsets('19', input).nativeCode, 1);
  assert.deepEqual(h.writes, [{ schemaVersion: 1, leaseKey: '19', ...input }]);
  const wide = { ...raw, width: 100000 };
  const draft = { expected: margins, margins: { ...margins, left: 32768 } };
  assert.deepEqual(checkedHwpxTextboxInnerInsetsChange(draft, wide), draft);
  assert.throws(
    () => checkedHwpxTextboxInnerInsetsChange(draft, wide, 'hwp5'),
    /InvalidTextboxInnerInsets/,
  );
  assert.equal(
    checkedHwpxTextboxInnerInsetsChange(
      { ...draft, margins: { ...margins, left: 32767 } },
      wide,
      'hwp5',
    ).margins.left,
    32767,
  );
});

test('HWP5 inner insets pin exact direct rectangle control, anchor and body list', () => {
  const section = 0,
    drawingNode = 52,
    controlNode = 51,
    listNode = 53;
  const target = { kind: 'drawing', section, drawingNode };
  const binding = { section, controlNode, hostParagraph: 0, anchorUnit: 8 };
  const node = { component_node: drawingNode, control_node: controlNode };
  const root = {
    ...binding,
    componentNode: drawingNode,
    source: { ...node, kind_id: 0x24726563 },
    anchor: node,
  };
  const drawing = {
    ...binding,
    drawingNode,
    source: { group_context: null, text: { list_node: listNode } },
  };
  const body = {
    section,
    controlNode,
    listNode,
    kind: 'body',
    ownerNode: drawingNode,
    source: {
      kind: 'body',
      owner_node: drawingNode,
      control_node: controlNode,
      list_node: listNode,
    },
  };
  const content = { drawings: [drawing], hwp5Drawings: [root], hwp5DrawingBodies: [body] };
  assert.equal(matchesHwp5TextboxInnerInsetsProjection(content, target), true);
  for (const invalid of [
    { ...content, hwp5Drawings: [root, root] },
    { ...content, hwp5DrawingBodies: [body, body] },
    {
      ...content,
      hwp5DrawingBodies: [{ ...body, source: { ...body.source, list_node: listNode + 1 } }],
    },
    { ...content, drawings: [{ ...drawing, anchorUnit: 9 }] },
    { ...content, drawings: [{ ...drawing, source: { ...drawing.source, text: null } }] },
  ])
    assert.equal(matchesHwp5TextboxInnerInsetsProjection(invalid, target), false);

  const group = { root_anchor: 40, parent_container: 45, depth: 2 };
  const groupRoot = { ...root, componentNode: 40, source: { ...root.source, kind_id: 0x24636f6e } };
  const child = {
    ...drawing,
    groupedTextboxInsetsSource: true,
    source: { ...drawing.source, group_context: group },
  };
  const proof = {
    plain_unlinked_group_text: true,
    owner_node: drawingNode,
    list_node: listNode,
    control_node: controlNode,
    root_node: 40,
    parent_container_node: 45,
  };
  const grouped = {
    drawings: [child],
    hwp5Drawings: [groupRoot],
    hwp5DrawingBodies: [{ ...body, groupTextPrintProof: proof }],
  };
  assert.equal(matchesHwp5TextboxInnerInsetsProjection(grouped, target), true);
  for (const invalid of [
    { ...grouped, hwp5DrawingBodies: [body] },
    {
      ...grouped,
      hwp5DrawingBodies: [
        { ...body, groupTextPrintProof: { ...proof, parent_container_node: 46 } },
      ],
    },
    { ...grouped, drawings: [{ ...child, groupedTextboxInsetsSource: false }] },
    { ...grouped, hwp5Drawings: [{ ...groupRoot, anchorUnit: 9 }] },
  ])
    assert.equal(matchesHwp5TextboxInnerInsetsProjection(invalid, target), false);
});

test('Core binds grouped insets to the child text list and the group anchor', () => {
  const rectangle = {
    section: 0,
    drawingNode: 52,
    hostParagraph: 0,
    anchorUnit: 1,
    anchorNode: 20,
  };
  const drawing = {
    ...rectangle,
    plainUnlinkedGroupText: true,
    source: {
      drawing_node: 52,
      group_context: { root_anchor: 20, parent_container: 40, depth: 2 },
      text: { node: 54, list_node: 55 },
    },
  };
  const host = { section: 0, paragraph: 0, text: 'x\ufffc' };
  const body = {
    section: 0,
    paragraph: 1,
    drawingText: { drawingNode: 52, textNode: 54, listNode: 55 },
  };
  const source = { rectangles: [rectangle], drawings: [drawing], paragraphs: [host, body] };
  assert.equal(matchesHwpxTextboxInnerInsetsProjection(source, target), true);
  for (const invalid of [
    { ...source, drawings: [{ ...drawing, plainUnlinkedGroupText: false }] },
    { ...source, rectangles: [{ ...rectangle, anchorNode: 21 }] },
    { ...source, paragraphs: [{ ...host, text: 'xy' }, body] },
    { ...source, paragraphs: [host, { ...body, clipped: true }] },
    {
      ...source,
      paragraphs: [host, { ...body, drawingText: { ...body.drawingText, listNode: 56 } }],
    },
    { ...source, paragraphs: [host, body, { ...body, paragraph: 2 }] },
  ])
    assert.equal(matchesHwpxTextboxInnerInsetsProjection(invalid, target), false);
});
