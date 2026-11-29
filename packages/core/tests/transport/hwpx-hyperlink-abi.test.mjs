import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHwpxHyperlinkApi } from '../../../../js/hwpx-hyperlink-api.mjs';

const target = { beginElement: 4, endElement: 8, beginId: 6 };
const selector = { operation: 'retarget', section: 0, paragraph: 1, target };
const url = 'https://EXAMPLE.org.:00443/a%2f?q=1&b=2';
function harness(version = 1, binding = { session: 's1', serial: '0' }) {
  let output, input;
  const calls = { writes: [], free: 0 };
  const wasm = {
    hwpx_edit_hyperlink_version: () => version,
    hwpx_edit_hyperlink_options() {
      output = new TextEncoder().encode(
        JSON.stringify({
          selector: input,
          ownerElement: 1,
          textElement: null,
          expectedText: null,
          expectedUrl: 'https://example.org',
          historyRevision: 9,
          binding,
        }),
      );
      return 1;
    },
    hwpx_edit_apply_hyperlink() {
      calls.writes.push(input);
      return 2;
    },
    hwpx_edit_output_len: () => output.length,
    hwpx_edit_output_ptr: () => 1,
    hwpx_edit_output_free: () => calls.free++,
  };
  const memory = {
    copy: () => output.slice(),
    withBytes(bytes, invoke) {
      input = JSON.parse(new TextDecoder().decode(bytes));
      return invoke(1, bytes.length);
    },
  };
  return { api: createHwpxHyperlinkApi({ wasm, memory, check() {} }), calls, wasm };
}

test('optional Native ABI rejects wrong version or missing function', () => {
  const { api } = harness(2);
  assert.equal(api.supportsHyperlinkEdit(), false);
  assert.throws(() => api.hyperlinkOptions(selector), /HyperlinkAbiUnavailable/);
  const partial = harness();
  delete partial.wasm.hwpx_edit_apply_hyperlink;
  assert.equal(partial.api.supportsHyperlinkEdit(), false);
});

test('cloned witness carries exact target and URL, and cannot cross editor instances', () => {
  const { api, calls } = harness();
  const witness = structuredClone(api.hyperlinkOptions(selector));
  assert.equal(calls.free, 1);
  const foreign = harness();
  assert.throws(() => foreign.api.applyHyperlink({ witness, url }), /InvalidHyperlinkWitness/);
  assert.equal(foreign.calls.writes.length, 0);
  assert.throws(
    () => api.applyHyperlink({ witness, url: 'https://example.org/%2' }),
    /InvalidHyperlinkUrl/,
  );
  assert.equal(calls.writes.length, 0);
  assert.equal(api.applyHyperlink({ witness, url }).nativeCode, 2);
  assert.deepEqual(calls.writes[0].witness.selector, { ...selector, range: null });
  assert.equal(calls.writes[0].witness.binding.session, 's1');
  assert.equal(calls.writes[0].url, url);
});

test('rejects an empty session and a nondecimal serial and releases output', () => {
  for (const binding of [
    { session: '', serial: '0' },
    { session: 's1', serial: 's1' },
  ]) {
    const { api, calls } = harness(1, binding);
    assert.throws(() => api.hyperlinkOptions(selector), /InvalidHyperlinkWitness/);
    assert.equal(calls.free, 1);
  }
});
