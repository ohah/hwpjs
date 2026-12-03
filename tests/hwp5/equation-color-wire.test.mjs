import assert from 'node:assert/strict';
import test from 'node:test';
import { createEditor } from '../../packages/core/src/editor/create-editor.ts';
import {
  createHwp5EquationColorApi,
  createHwpxEquationColorApi,
} from '../../js/hwp5-equation-color.mjs';
const target = { kind: 'equation', section: 0, equationNode: 34 };
const capture = {
  schemaVersion: 1,
  lease: '17',
  section: 0,
  equationNode: 34,
  layout: 'version-only',
  historyRevision: 1,
  colorRgb: 0x010203,
};
const change = { expectedColorRgb: capture.colorRgb, colorRgb: 0xa012ef };
const stale = /StaleHwp5EquationColorCapture/;
function harness(code, raw = capture, format = 'hwp5') {
  const makeApi = format === 'hwp5' ? createHwp5EquationColorApi : createHwpxEquationColorApi;
  const prefix = format + '_edit_';
  const bytes = new TextEncoder().encode(JSON.stringify(raw));
  let packet;
  const writes = [],
    releases = [];
  const api = makeApi({
    check() {},
    memory: {
      error: () => Error('NativeColorRejected'),
      copy: () => bytes,
      withBytes(data, fn) {
        packet = JSON.parse(new TextDecoder().decode(data));
        return fn(0, data.length);
      },
    },
    wasm: {
      [prefix + 'equation_color_version']: () => 1,
      [prefix + 'equation_color_capture']:
        format === 'hwp5'
          ? (section, node, layout) => {
              assert.deepEqual([section, node, layout], [0, 34, 0]);
              return 1;
            }
          : (section, node) => {
              assert.deepEqual([section, node], [0, 34]);
              return 1;
            },
      [prefix + 'equation_color_apply'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len);
        writes.push(packet);
        return code;
      },
      [prefix + 'equation_color_release'](ptr, len) {
        assert.equal(ptr, 0);
        assert.ok(len);
        releases.push(packet);
        return 1;
      },
      [prefix + 'output_ptr']: () => 0,
      [prefix + 'output_len']: () => bytes.length,
      [prefix + 'output_free']() {},
    },
  });
  return { api, writes, releases };
}

test('H5 equation color uses exact RGB and consumes its own Native lease for all outcomes', () => {
  for (const [code, application] of [
    [0, 'unapplied'],
    [1, 'applied'],
    [2, 'unapplied'],
    [3, 'unknown'],
  ]) {
    const h = harness(code);
    assert.equal(h.api.hwp5EquationColorVersion(), 1);
    assert.deepEqual(h.api.captureHwp5EquationColor(target), capture);
    assert.throws(() => h.api.applyHwp5EquationColor('18', change), stale);
    assert.throws(
      () => h.api.applyHwp5EquationColor('17', { ...change, colorRgb: 0x1000000 }),
      /InvalidHwp5EquationColor/,
    );
    assert.throws(
      () => h.api.applyHwp5EquationColor('17', { ...change, expectedColorRgb: 0 }),
      /StaleHwp5EquationColorValue/,
    );
    const input = code === 2 ? { ...change, colorRgb: capture.colorRgb } : change;
    const result = h.api.applyHwp5EquationColor('17', input);
    assert.equal(result.application, application);
    assert.equal(result.nativeCode, code);
    assert.deepEqual(h.writes, [{ schemaVersion: 1, lease: '17', ...input }]);
    assert.throws(() => h.api.applyHwp5EquationColor('17', input), stale);
  }
});

test('H5 equation color rejects wrong owner or layout and releases a parsed lease', () => {
  for (const raw of [
    { ...capture, equationNode: 35 },
    { ...capture, layout: 'with-font' },
    { ...capture, historyRevision: 0xffffffff },
  ]) {
    const h = harness(1, raw);
    assert.throws(
      () => h.api.captureHwp5EquationColor(target),
      /BindingMismatch|InvalidHwp5EquationColorCapture/,
    );
    assert.deepEqual(h.releases, [{ schemaVersion: 1, lease: '17' }]);
  }
  const old = createHwp5EquationColorApi({ wasm: {}, memory: {}, check() {} });
  assert.equal(old.hwp5EquationColorVersion(), 0);
  assert.throws(() => old.captureHwp5EquationColor(target), /Hwp5EquationColorUnavailable/);
});

test('H5 equation color is only reachable via the typed Core port', async () => {
  const editor = createEditor({ runtimeFactory: () => assert.fail('no runtime') });
  try {
    for (const step of ['capture', 'apply', 'release']) {
      const kind = 'hwp5-equation-color-' + step;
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

test('HWPX color captures without a layout word and consumes format-local lease', () => {
  const { layout, ...raw } = capture;
  const h = harness(1, raw, 'hwpx');
  assert.equal(h.api.hwpxEquationColorVersion(), 1);
  assert.deepEqual(h.api.captureHwpxEquationColor(target), raw);
  assert.equal(h.api.applyHwpxEquationColor(raw.lease, change).application, 'applied');
  assert.deepEqual(h.writes, [{ schemaVersion: 1, lease: raw.lease, ...change }]);
  assert.throws(
    () => h.api.applyHwpxEquationColor(raw.lease, change),
    /StaleHwpxEquationColorCapture/,
  );

  const wrong = harness(1, { ...raw, layout }, 'hwpx');
  assert.throws(() => wrong.api.captureHwpxEquationColor(target), /InvalidObjectGeometryRequest/);
  assert.deepEqual(wrong.releases, [{ schemaVersion: 1, lease: raw.lease }]);
});
