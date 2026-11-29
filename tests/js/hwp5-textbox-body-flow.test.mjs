import assert from 'node:assert/strict';
import test from 'node:test';
import {
  checkedHwp5TextboxBodyFlow,
  checkedHwp5TextboxBodyFlowRequest,
  createHwp5TextboxBodyFlowApi,
  decodeHwp5TextboxBodyFlow,
  hwp5TextboxBodyFlowOptions,
} from '../../js/hwp5-textbox-body-flow.mjs';

test('Table 70 source wraps are independent of legacy visual fallback', () => {
  const labels = [
    'SQUARE',
    'TIGHT',
    'THROUGH',
    'TOP_AND_BOTTOM',
    'BEHIND_TEXT',
    'IN_FRONT_OF_TEXT',
    null,
    null,
  ];
  for (const [rawWrap, textWrap] of labels.entries()) {
    assert.deepEqual(decodeHwp5TextboxBodyFlow((rawWrap << 21) | (2 << 24)), {
      rawWrap,
      textWrap,
      textFlow: 'RIGHT_ONLY',
    });
  }
  for (const flags of [-1, -0, 0x100000000, '0', NaN])
    assert.throws(() => decodeHwp5TextboxBodyFlow(flags));
});

test('capabilities separately admit Square side edits and verified TopAndBottom', () => {
  const none = { squareSides: false, topAndBottom: false };
  const sideOnly = { squareSides: true, topAndBottom: false };
  const verticalOnly = { squareSides: false, topAndBottom: true };
  assert.equal(hwp5TextboxBodyFlowOptions(0, none), null);
  assert.equal(hwp5TextboxBodyFlowOptions(3 << 21, sideOnly), null);
  assert.equal(hwp5TextboxBodyFlowOptions(1 << 21, verticalOnly), null);
  assert.equal(hwp5TextboxBodyFlowOptions(1, verticalOnly), null);
  assert.equal(hwp5TextboxBodyFlowOptions(2 << 24, verticalOnly), null);
  assert.deepEqual(hwp5TextboxBodyFlowOptions(2 << 24, sideOnly), {
    wraps: ['SQUARE'],
    sides: ['BOTH_SIDES', 'LEFT_ONLY', 'RIGHT_ONLY', 'LARGEST_ONLY'],
  });
  for (const rawWrap of [0, 3])
    assert.deepEqual(hwp5TextboxBodyFlowOptions(rawWrap << 21, verticalOnly), {
      wraps: ['SQUARE', 'TOP_AND_BOTTOM'],
      sides: ['BOTH_SIDES'],
    });
});

function textboxWitness() {
  const words = { lo: 1, hi: 0 };
  return {
    schemaVersion: 1,
    format: 'hwp5',
    selector: { kind: 'textbox', section: 0, node: 17 },
    owner: {
      control_node: 16,
      component_node: 17,
      paragraph_node: 4,
      paragraph: 0,
      anchor_unit: 0,
      instance_id: 1,
      source_sha256: Array(32).fill(1),
    },
    ticket: { document: words, generation: words, owner: words, epoch: words },
    viewEpoch: words,
    historyRevision: 0,
    flags: 0,
    flow: { textWrap: 'SQUARE', textFlow: 'BOTH_SIDES' },
    editable: true,
    reason: null,
  };
}

test('Native V1 rejects projected labels and preserves exact owner and side in the write', () => {
  const witness = textboxWitness();
  assert.throws(() => checkedHwp5TextboxBodyFlow({ ...witness, flags: 1 << 21 }));
  assert.throws(() =>
    checkedHwp5TextboxBodyFlow({ ...witness, owner: { ...witness.owner, component_node: 16 } }),
  );
  assert.throws(() =>
    checkedHwp5TextboxBodyFlowRequest({
      schemaVersion: 1,
      witness,
      flow: { textWrap: 'TOP_AND_BOTTOM', textFlow: 'LEFT_ONLY' },
    }),
  );
  const opaque = {
    ...witness,
    flags: 1 << 21,
    flow: null,
    editable: false,
    reason: 'UnsupportedTextboxBodyFlowMode',
  };
  assert.equal(checkedHwp5TextboxBodyFlow(opaque).flow, null);

  let version = 0,
    frees = 0,
    request;
  const encoder = new TextEncoder(),
    decoder = new TextDecoder();
  const output = encoder.encode(JSON.stringify(witness));
  const api = createHwp5TextboxBodyFlowApi({
    wasm: {
      hwp5_edit_textbox_body_flow_version: () => version,
      hwp5_edit_textbox_body_flow: (section, node) => {
        assert.deepEqual([section, node], [0, 17]);
        return 1;
      },
      hwp5_edit_output_ptr: () => 100,
      hwp5_edit_output_len: () => output.length,
      hwp5_edit_output_free: () => frees++,
      hwp5_edit_set_textbox_body_flow: () => 2,
    },
    memory: {
      copy: () => output,
      withBytes(bytes, callback) {
        request = JSON.parse(decoder.decode(bytes));
        return callback(200, bytes.length);
      },
    },
    check() {},
  });
  assert.equal(api.supportsTextboxBodyFlow(), false);
  version = 1;
  const captured = api.textboxBodyFlow(0, 17);
  assert.equal(frees, 1);
  const change = { textWrap: 'SQUARE', textFlow: 'LEFT_ONLY' };
  assert.equal(
    api.setTextboxBodyFlow({ schemaVersion: 1, witness: captured, flow: change }).nativeCode,
    2,
  );
  assert.deepEqual(request, { schemaVersion: 1, witness, flow: change });
});
