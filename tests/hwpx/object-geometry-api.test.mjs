import test from 'node:test';
import assert from 'node:assert/strict';
import { createObjectGeometryApi } from '../../js/object-geometry-api.mjs';
import { objectGeometryMessage } from '../../js/object-geometry-edit.mjs';
const observation = () => ({
  format: 'hwpx',
  selector: { kind: 'chart', section: 0, node: 17 },
  owner: {
    ownerNode: 23,
    componentNode: 19,
    paragraph: 0,
    anchorUnit: 0,
    sourceSha256: Array(32).fill(1),
    link: 'chart:4:path1:x',
  },
  frame: {
    width: 30000,
    height: 20000,
    horizontalOffset: 0,
    verticalOffset: 0,
    treatAsCharacter: true,
  },
  editable: { size: true, position: true },
  reason: null,
  historyRevision: 2,
  binding: { session: 's1', serial: '7' },
});
function harness(format = 'hwpx') {
  const prefix = format + '_edit_';
  let source = { ...observation(), format },
    payload,
    code = 1,
    freed = 0,
    cleanup = false;
  const writes = [];
  const wasm = {
    [prefix + 'object_geometry']() {
      return 1;
    },
    [prefix + 'set_object_geometry']() {
      writes.push(payload);
      return code;
    },
    [prefix + 'output_ptr']() {
      return 0;
    },
    [prefix + 'output_len']() {
      return new TextEncoder().encode(JSON.stringify(source)).length;
    },
    [prefix + 'output_free']() {
      freed++;
    },
  };
  const memory = {
    copy() {
      return new TextEncoder().encode(JSON.stringify(source));
    },
    error() {
      return Error('NativeGeometryRejected');
    },
    withBytes(bytes, callback) {
      payload = JSON.parse(new TextDecoder().decode(bytes));
      const result = callback(0, bytes.length);
      if (cleanup) throw Error('NativeCleanupFailed');
      return result;
    },
  };
  const api = createObjectGeometryApi({ wasm, memory, format, check() {} });
  return {
    api,
    writes,
    get source() {
      return source;
    },
    set source(value) {
      source = value;
    },
    set code(value) {
      code = value;
    },
    set cleanup(value) {
      cleanup = value;
    },
    get freed() {
      return freed;
    },
    create: () => createObjectGeometryApi({ wasm, memory, format, check() {} }),
  };
}
test('facade keeps actual Native owner evidence and strips only its private instance scope at write', () => {
  const h = harness(),
    before = h.api.objectGeometry(h.source.selector);
  assert.notEqual(before.binding.session, 's1');
  const out = h.api.setObjectGeometry(objectGeometryMessage(before, { width: 40000 }).request);
  assert.equal(out.application, 'applied');
  assert.equal(h.writes.length, 1);
  assert.equal(h.writes[0].binding.session, 's1');
  assert.equal(h.writes[0].expected.width, 30000);
  assert.deepEqual(h.writes[0].patch, { width: 40000 });
  assert.equal(h.freed, 2);
});
test('different facade instance and reopened Native document cannot reuse old geometry observation', () => {
  const h = harness(),
    before = h.api.objectGeometry(h.source.selector),
    r = objectGeometryMessage(before, { width: 42 }).request;
  assert.equal(h.create().setObjectGeometry(r).application, 'unapplied');
  h.source = { ...h.source, binding: { session: 's2', serial: '7' } };
  assert.equal(h.api.setObjectGeometry(r).application, 'unapplied');
  assert.equal(h.writes.length, 0);
});
test('same frame after Native ABA revision/serial still rejects stale authority', () => {
  for (const update of [{ historyRevision: 4 }, { binding: { session: 's1', serial: '9' } }]) {
    const h = harness(),
      before = h.api.objectGeometry(h.source.selector);
    h.source = { ...h.source, ...update };
    assert.equal(
      h.api.setObjectGeometry(objectGeometryMessage(before, { width: 42 }).request).application,
      'unapplied',
    );
    assert.equal(h.writes.length, 0);
  }
});
test('owner/link/hash/current frame mismatch drops mutation before native writer', () => {
  for (const change of [
    (x) => x.owner.sourceSha256[0]++,
    (x) => (x.owner.link += 'x'),
    (x) => x.owner.anchorUnit++,
    (x) => x.frame.width++,
  ]) {
    const h = harness(),
      before = h.api.objectGeometry(h.source.selector);
    change(h.source);
    assert.equal(
      h.api.setObjectGeometry(objectGeometryMessage(before, { width: 42 }).request).application,
      'unapplied',
    );
    assert.equal(h.writes.length, 0);
  }
});
test('fresh size/position protection is independent and no preview can grant permission', () => {
  const h = harness(),
    before = h.api.objectGeometry(h.source.selector);
  h.source.editable.size = false;
  assert.equal(
    h.api.setObjectGeometry(objectGeometryMessage(before, { width: 42 }).request).application,
    'unapplied',
  );
  assert.equal(h.writes.length, 0);
  assert.equal(
    h.api.setObjectGeometry(objectGeometryMessage(before, { horizontalOffset: -5 }).request)
      .application,
    'applied',
  );
});
test('request getters are rejected before any fresh native observation is requested', () => {
  const h = harness(),
    before = h.api.objectGeometry(h.source.selector),
    r = { ...objectGeometryMessage(before, { width: 42 }).request };
  let calls = 0;
  Object.defineProperty(r, 'expected', {
    get() {
      calls++;
      return before.frame;
    },
  });
  assert.throws(() => h.api.setObjectGeometry(r));
  assert.equal(calls, 0);
  assert.equal(h.freed, 1);
});
test('primitive native rejection/noop/unknown and cleanup-after-commit retain exact completion', () => {
  for (const [code, application] of [
    [0, 'unapplied'],
    [2, 'unapplied'],
    [3, 'unknown'],
  ]) {
    const h = harness(),
      before = h.api.objectGeometry(h.source.selector);
    h.code = code;
    assert.equal(
      h.api.setObjectGeometry(objectGeometryMessage(before, { width: 42 }).request).application,
      application,
    );
    assert.equal(h.writes.length, 1);
  }
  const h = harness(),
    before = h.api.objectGeometry(h.source.selector);
  h.cleanup = true;
  const out = h.api.setObjectGeometry(objectGeometryMessage(before, { width: 42 }).request);
  assert.equal(out.application, 'applied');
  assert.equal(out.cleanupError, 'NativeCleanupFailed');
  assert.equal(h.writes.length, 1);
});
test('object key insertion order cannot reject an otherwise exact current native frame', () => {
  const h = harness(),
    before = h.api.objectGeometry(h.source.selector),
    request = objectGeometryMessage(before, { width: 42 }).request;
  assert.equal(
    h.api.setObjectGeometry({
      ...request,
      expected: Object.fromEntries(Object.entries(request.expected).reverse()),
      owner: Object.fromEntries(Object.entries(request.owner).reverse()),
    }).application,
    'applied',
  );
});

test('HWP5 chart writer combines placement with size and enforces fresh field authority', () => {
  const h = harness('hwp5');
  h.source.editable = { size: true, position: false, inlinePlacement: true };
  const before = h.api.objectGeometry(h.source.selector);
  assert.deepEqual(before.editable, h.source.editable);
  const { request } = objectGeometryMessage(before, { treatAsCharacter: false });
  for (const extra of [{ verticalOffset: 42 }, { horizontalOffset: 5 }]) {
    const out = h.api.setObjectGeometry({
      ...request,
      patch: { treatAsCharacter: true, ...extra },
    });
    assert.equal(out.error, 'ObjectGeometryPlacementMustBeStandalone');
  }
  for (const capability of [{}, { inlinePlacement: false }]) {
    h.source.editable = { size: true, position: true, ...capability };
    assert.equal(h.api.setObjectGeometry(request).error, 'ObjectGeometryReadOnly');
  }
  assert.deepEqual(h.writes, []);
  h.source.editable = { size: false, position: false, inlinePlacement: true };
  assert.equal(h.api.setObjectGeometry(request).application, 'applied');
  assert.deepEqual(
    h.writes.map((write) => write.patch),
    [{ treatAsCharacter: false }],
  );
  const combined = { treatAsCharacter: false, width: 42, horizontalOffset: -5 };
  assert.equal(
    h.api.setObjectGeometry({ ...request, patch: combined }).error,
    'ObjectGeometryReadOnly',
  );
  h.source.editable.size = true;
  assert.deepEqual(objectGeometryMessage(before, combined).request.patch, combined);
  assert.equal(h.api.setObjectGeometry({ ...request, patch: combined }).application, 'applied');
  assert.deepEqual(h.writes.at(-1).patch, combined);
  h.source.editable.inlinePlacement = 'true';
  assert.throws(() => h.api.objectGeometry(h.source.selector), /InvalidObjectGeometryObservation/);
});

test('explicit placement opt-out blocks inline toggles but preserves size and offsets', () => {
  const h = harness();
  h.source = { ...h.source, selector: { kind: 'drawing', section: 0, node: 31 } };
  const legacy = h.api.objectGeometry(h.source.selector);
  const toggle = objectGeometryMessage(legacy, { treatAsCharacter: false }).request;
  h.source.editable.inlinePlacement = false;
  const before = h.api.objectGeometry(h.source.selector);
  assert.throws(
    () => objectGeometryMessage(before, { treatAsCharacter: false }),
    /ObjectGeometryWriteUnavailable/,
  );
  assert.equal(h.api.setObjectGeometry(toggle).error, 'ObjectGeometryReadOnly');
  assert.equal(h.writes.length, 0);
  const patch = { width: 40000, verticalOffset: -5 };
  assert.equal(
    h.api.setObjectGeometry(objectGeometryMessage(before, patch).request).application,
    'applied',
  );
  delete h.source.editable.inlinePlacement;
  assert.equal(h.api.setObjectGeometry(toggle).application, 'applied');
  assert.deepEqual(
    h.writes.map((write) => write.patch),
    [patch, { treatAsCharacter: false }],
  );
});
