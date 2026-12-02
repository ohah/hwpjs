import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createChartObjectDeleteApi,
  createGeneratedTableDeleteApi,
} from '../../js/chart-object-delete.mjs';

function fixture(format, { reply = { schemaVersion: 1, leaseKey: '17' }, code = 1 } = {}) {
  const prefix = format + '_edit_';
  const output = new TextEncoder().encode(JSON.stringify(reply));
  const calls = [];
  let request;
  const wasm = {
    [prefix + 'chart_delete_version']: () => 1,
    [prefix + 'chart_delete_capture'](section, target) {
      calls.push(['capture', section, target]);
      return 1;
    },
    [prefix + 'output_ptr']: () => 10,
    [prefix + 'output_len']: () => output.length,
    [prefix + 'output_free']: () => calls.push(['free']),
    [prefix + 'delete_chart'](pointer, length) {
      assert.equal(pointer, 20);
      assert.equal(length, request.length);
      calls.push(['apply', JSON.parse(new TextDecoder().decode(request))]);
      return code;
    },
  };
  const api = createChartObjectDeleteApi({
    format,
    wasm,
    check() {},
    memory: {
      copy(pointer, length) {
        assert.equal(pointer, 10);
        assert.equal(length, output.length);
        return output;
      },
      withBytes(value, apply) {
        request = value;
        return apply(20, value.length);
      },
      error: () => Error('Native diagnostic'),
    },
  });
  return { api, calls, wasm };
}

for (const format of ['hwp5', 'hwpx']) {
  test(format + ' chart deletion captures and applies one exact lease', () => {
    const { api, calls } = fixture(format);
    assert.equal(api.supportsChartDeletionAbi(), true);
    assert.deepEqual(api.deleteChartObject(2, 6), {
      nativeCode: 1,
      application: 'applied',
      changed: true,
    });
    assert.deepEqual(calls, [
      ['capture', 2, 6],
      ['free'],
      ['apply', { schemaVersion: 1, leaseKey: '17' }],
    ]);
  });
}

test('older and malformed ABI cannot capture a target', () => {
  const { api, calls, wasm } = fixture('hwp5');
  wasm.hwp5_edit_delete_chart = () => 1;
  assert.equal(api.supportsChartDeletionAbi(), false);
  assert.throws(() => api.deleteChartObject(0, 6), /ChartDeletionUnavailable/u);
  assert.deepEqual(calls, []);
});

test('invalid indices and leases cannot invoke deletion', () => {
  for (const leaseKey of ['0', '2\n', '18446744073709551616', 17]) {
    const { api, calls } = fixture('hwpx', { reply: { schemaVersion: 1, leaseKey } });
    assert.throws(() => api.deleteChartObject(0, -0), /InvalidChartDeletionTarget/u);
    assert.throws(() => api.deleteChartObject(0, 6), /InvalidChartDeletionCapture/u);
    assert.deepEqual(calls, [['capture', 0, 6], ['free']]);
  }
});

test('uncertain completion preserves the diagnostic and does not retry', () => {
  const { api, calls } = fixture('hwp5', { code: 3 });
  assert.deepEqual(api.deleteChartObject(0, 6), {
    nativeCode: 3,
    application: 'unknown',
    changed: null,
    error: 'Native diagnostic',
  });
  assert.equal(calls.filter(([name]) => name === 'apply').length, 1);
});

test('generated table deletion uses an exact decimal identity and a private lease', () => {
  const decoder = new TextDecoder();
  const reply = new TextEncoder().encode(JSON.stringify({ schemaVersion: 1, leaseKey: '18' }));
  const calls = [];
  let input;
  const wasm = {
    hwpx_edit_created_table_delete_version: () => 1,
    hwpx_edit_created_table_delete_capture(pointer, length) {
      assert.equal(pointer, 20);
      assert.equal(length, input.length);
      calls.push(JSON.parse(decoder.decode(input)));
      return 1;
    },
    hwpx_edit_output_ptr: () => 1,
    hwpx_edit_output_len: () => reply.length,
    hwpx_edit_output_free() {},
    hwpx_edit_delete_created_table(pointer, length) {
      assert.equal(pointer, 20);
      assert.equal(length, input.length);
      calls.push(JSON.parse(decoder.decode(input)));
      return 1;
    },
  };
  const editor = createGeneratedTableDeleteApi({
    format: 'hwpx',
    wasm,
    check() {},
    memory: {
      withBytes(bytes, fn) {
        input = bytes;
        return fn(20, bytes.length);
      },
      copy: () => reply,
    },
  });
  assert.throws(() => editor.deleteCreatedTable(1, '4\n'), /InvalidCreatedTableDeletionTarget/u);
  assert.throws(
    () => editor.deleteCreatedTable(1, '18446744073709551616'),
    /InvalidCreatedTableDeletionTarget/u,
  );
  assert.equal(editor.deleteCreatedTable(1, '9007199254740993').application, 'applied');
  assert.deepEqual(calls, [
    { section: 1, identity: '9007199254740993' },
    { schemaVersion: 1, leaseKey: '18' },
  ]);
});
