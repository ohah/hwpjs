import assert from 'node:assert/strict';
import test from 'node:test';
import { createHwpxChartTitleEditApi } from '../../js/hwpx-chart-title-edit.mjs';

const encoder = new TextEncoder();
function fixture() {
  let reply = encoder.encode(
    JSON.stringify({ schemaVersion: 1, title: '기존 제목 ', witness: Array(32).fill(23) }),
  );
  const calls = [];
  const wasm = {
    hwpx_edit_chart_title_version: () => 1,
    hwpx_edit_chart_rich_text_max_bytes: () => 32,
    hwpx_edit_chart_title_capture(section, wrapper) {
      calls.push(['capture', section, wrapper]);
      return 1;
    },
    hwpx_edit_chart_title_apply(section, wrapper, witness, witnessLen, text, textLen) {
      calls.push(['apply', section, wrapper, witness, witnessLen, text, textLen]);
      return 1;
    },
    hwpx_edit_output_len: () => reply.length,
    hwpx_edit_output_ptr: () => 80,
    hwpx_edit_output_free: () => calls.push(['free']),
  };
  let ptr = 100;
  const api = createHwpxChartTitleEditApi({
    wasm,
    memory: {
      copy(address, length) {
        assert.equal(address, 80);
        return reply.slice(0, length);
      },
      withBytes(bytes, action) {
        const address = ptr;
        ptr += bytes.length + 1;
        calls.push(['alloc', Array.from(bytes)]);
        return action(address, bytes.length);
      },
    },
    ready() {},
    uint(value) {
      assert(Number.isInteger(value) && value >= 0 && value <= 0xffffffff);
    },
    encodedText(text) {
      if (typeof text !== 'string' || !text.isWellFormed()) throw Error('InvalidText');
      return encoder.encode(text);
    },
  });
  return {
    api,
    wasm,
    calls,
    setReply(value) {
      reply = encoder.encode(JSON.stringify(value));
    },
  };
}

test('chart title edit binds Native address and preserves exact UTF-8 and captured title', () => {
  const { api, calls } = fixture();
  const capture = api.captureHwpxChartTitle(2, 30);
  assert.deepEqual(capture, { section: 2, wrapper: 30, title: '기존 제목 ', maxBytes: 32 });
  const value = '  새 제목 😀\n ';
  assert.throws(
    () => api.editHwpxChartTitle({ ...capture }, { expected: capture.title, value }),
    /StaleChartTitleCapture/,
  );
  assert.throws(
    () => api.editHwpxChartTitle(capture, { expected: capture.title.trim(), value }),
    /ChartTitleExpectedMismatch/,
  );
  assert.throws(
    () => api.editHwpxChartTitle(capture, { expected: capture.title, value: '😀'.repeat(9) }),
    /LimitExceeded/,
  );
  assert.deepEqual(api.editHwpxChartTitle(capture, { expected: capture.title, value }), {
    nativeCode: 1,
    application: 'applied',
    changed: true,
  });
  const expectedBytes = Array.from(encoder.encode(value));
  assert.deepEqual(calls, [
    ['capture', 2, 30],
    ['free'],
    ['alloc', Array(32).fill(23)],
    ['alloc', expectedBytes],
    ['apply', 2, 30, 100, 32, 133, expectedBytes.length],
  ]);
  assert.throws(
    () => api.editHwpxChartTitle(capture, { expected: capture.title, value }),
    /StaleChartTitleCapture/,
  );
});

test('chart title edit requires the complete optional ABI and frees invalid capture replies', () => {
  const { api, wasm, calls, setReply } = fixture();
  setReply({ schemaVersion: 1, title: 'text', witness: [23] });
  assert.throws(() => api.captureHwpxChartTitle(0, 1), /InvalidChartTitleCapture/);
  assert.deepEqual(calls, [['capture', 0, 1], ['free']]);
  wasm.hwpx_edit_chart_title_apply = undefined;
  assert.equal(api.supportsHwpxChartTitleEdit(), false);
  assert.throws(() => api.captureHwpxChartTitle(0, 1), /HwpxChartTitleEditUnavailable/);
  assert.deepEqual(calls, [['capture', 0, 1], ['free']]);
});
