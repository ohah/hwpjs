import { checkedObjectBodyFlow } from './object-body-flow.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';
import { ownObjectGeometryRecord } from './object-geometry-edit.mjs';

/** Table 70 source values, independent of the current display projection. */
const wraps = Object.freeze([
  'SQUARE',
  'TIGHT',
  'THROUGH',
  'TOP_AND_BOTTOM',
  'BEHIND_TEXT',
  'IN_FRONT_OF_TEXT',
]);
const sides = Object.freeze(['BOTH_SIDES', 'LEFT_ONLY', 'RIGHT_ONLY', 'LARGEST_ONLY']);

export function decodeHwp5TextboxBodyFlow(flags) {
  if (!Number.isInteger(flags) || Object.is(flags, -0) || flags < 0 || flags > 0xffffffff)
    throw Error('InvalidHwp5TextboxFlags');
  const rawWrap = (flags >>> 21) & 7;
  return Object.freeze({
    rawWrap,
    textWrap: wraps[rawWrap] ?? null,
    textFlow: sides[(flags >>> 24) & 3],
  });
}

/**
 * The caller binds capabilities to the current Native backend and verified projection
 * before issuing a target.
 */
export function hwp5TextboxBodyFlowOptions(flags, capabilities) {
  const source = decodeHwp5TextboxBodyFlow(flags);
  const proof = ownObjectGeometryRecord(capabilities, ['squareSides', 'topAndBottom']);
  if (typeof proof.squareSides !== 'boolean' || typeof proof.topAndBottom !== 'boolean')
    throw Error('InvalidHwp5TextboxBodyFlowCapability');
  if ((flags & 1) !== 0 || (source.rawWrap !== 0 && source.rawWrap !== 3)) return null;
  if (source.rawWrap === 3 && (!proof.topAndBottom || source.textFlow !== 'BOTH_SIDES'))
    return null;
  if (!proof.squareSides && !(proof.topAndBottom && source.textFlow === 'BOTH_SIDES')) return null;
  const allowedWraps = ['SQUARE'];
  if (proof.topAndBottom && source.textFlow === 'BOTH_SIDES') allowedWraps.push('TOP_AND_BOTTOM');
  return Object.freeze({
    wraps: Object.freeze(allowedWraps),
    sides: Object.freeze(
      proof.squareSides && source.rawWrap === 0 ? [...sides] : [source.textFlow],
    ),
  });
}

const keys = [
  'schemaVersion',
  'format',
  'selector',
  'owner',
  'ticket',
  'viewEpoch',
  'historyRevision',
  'flags',
  'flow',
  'editable',
  'reason',
];
const ownerKeys = [
  'control_node',
  'component_node',
  'paragraph_node',
  'paragraph',
  'anchor_unit',
  'instance_id',
];
const uint = (n) => Number.isInteger(n) && !Object.is(n, -0) && n >= 0 && n <= 0xffffffff;
const invalid = () => {
  throw Error('InvalidHwp5TextboxBodyFlow');
};
const words = (value) => {
  const result = ownObjectGeometryRecord(value, ['lo', 'hi']);
  if (!uint(result.lo) || !uint(result.hi)) invalid();
  return Object.freeze(result);
};
export function checkedHwp5TextboxBodyFlow(value) {
  const w = ownObjectGeometryRecord(value, keys);
  const selector = ownObjectGeometryRecord(w.selector, ['kind', 'section', 'node']);
  const owner = ownObjectGeometryRecord(w.owner, [...ownerKeys, 'source_sha256']);
  const ticket = ownObjectGeometryRecord(w.ticket, ['document', 'generation', 'owner', 'epoch']);
  const source = decodeHwp5TextboxBodyFlow(w.flags);
  const flow = w.flow === null ? null : checkedObjectBodyFlow(w.flow);
  const validWrap = source.rawWrap === 0 || source.rawWrap === 3;
  if (
    w.schemaVersion !== 1 ||
    w.format !== 'hwp5' ||
    selector.kind !== 'textbox' ||
    !uint(selector.section) ||
    !uint(selector.node) ||
    !ownerKeys.every((key) => uint(owner[key])) ||
    owner.component_node !== selector.node ||
    !uint(w.historyRevision) ||
    w.historyRevision === 0xffffffff ||
    typeof w.editable !== 'boolean' ||
    (w.reason !== null && (typeof w.reason !== 'string' || w.reason.length > 256)) ||
    (validWrap &&
      (!flow || flow.textWrap !== source.textWrap || flow.textFlow !== source.textFlow)) ||
    (!validWrap && flow !== null) ||
    (w.editable && (!flow || w.reason !== null || w.flags & 1))
  )
    invalid();
  const sha = owner.source_sha256;
  if (!Array.isArray(sha) || sha.length !== 32 || Reflect.ownKeys(sha).length !== 33) invalid();
  const digest = Array.from({ length: 32 }, (_, i) => {
    const entry = Object.getOwnPropertyDescriptor(sha, String(i));
    if (!entry || !uint(entry.value) || entry.value > 255) invalid();
    return entry.value;
  });
  return Object.freeze({
    ...w,
    flow,
    selector: Object.freeze(selector),
    owner: Object.freeze({ ...owner, source_sha256: Object.freeze(digest) }),
    ticket: Object.freeze(
      Object.fromEntries(Object.entries(ticket).map(([k, v]) => [k, words(v)])),
    ),
    viewEpoch: words(w.viewEpoch),
  });
}

export function checkedHwp5TextboxBodyFlowRequest(value) {
  const request = ownObjectGeometryRecord(value, ['schemaVersion', 'witness', 'flow']);
  const witness = checkedHwp5TextboxBodyFlow(request.witness);
  const flow = checkedObjectBodyFlow(request.flow);
  if (
    request.schemaVersion !== 1 ||
    !witness.editable ||
    !witness.flow ||
    !['SQUARE', 'TOP_AND_BOTTOM'].includes(flow.textWrap) ||
    ((flow.textWrap !== 'SQUARE' || witness.flow.textWrap !== 'SQUARE') &&
      flow.textFlow !== witness.flow.textFlow)
  )
    invalid();
  return Object.freeze({ schemaVersion: 1, witness, flow });
}

export function createHwp5TextboxBodyFlowApi({ wasm, memory, check }) {
  const prefix = 'hwp5_edit_';
  const version = prefix + 'textbox_body_flow_version';
  const read = prefix + 'textbox_body_flow';
  const write = prefix + 'set_textbox_body_flow';
  function supportsTextboxBodyFlow() {
    check();
    return (
      [
        version,
        read,
        write,
        prefix + 'output_len',
        prefix + 'output_ptr',
        prefix + 'output_free',
      ].every((name) => typeof wasm[name] === 'function') && wasm[version]() === 1
    );
  }
  function ready() {
    if (!supportsTextboxBodyFlow()) throw Error('Hwp5TextboxBodyFlowUnavailable');
  }
  return {
    supportsTextboxBodyFlow,
    textboxBodyFlow(section, componentNode) {
      ready();
      if (!uint(section) || !uint(componentNode)) invalid();
      try {
        if (wasm[read](section, componentNode) !== 1) throw memory.error();
        const length = wasm.hwp5_edit_output_len();
        if (!uint(length) || length < 1 || length > 16384) invalid();
        const bytes = memory.copy(wasm.hwp5_edit_output_ptr(), length);
        const witness = checkedHwp5TextboxBodyFlow(
          JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)),
        );
        if (witness.selector.section !== section || witness.selector.node !== componentNode)
          invalid();
        return witness;
      } finally {
        wasm.hwp5_edit_output_free();
      }
    },
    setTextboxBodyFlow(value) {
      ready();
      const request = checkedHwp5TextboxBodyFlowRequest(value);
      const bytes = new TextEncoder().encode(JSON.stringify(request));
      return applyNativeEdit(
        memory,
        bytes,
        (ptr, size) => wasm[write](ptr, size),
        'InvalidHwp5TextboxBodyFlowResult',
      );
    },
  };
}
