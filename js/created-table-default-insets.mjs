import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { createdTableIdentity } from './created-table-identity.mjs';
import { checkedOriginalTableDefaultInsetsPatch } from './original-table-default-insets.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const selectorKeys = ['section', 'identity', 'rows', 'columns'];
const observationKeys = [
  'schemaVersion',
  'format',
  ...selectorKeys,
  'margins',
  'lease',
  'historyRevision',
  'readOnly',
];
const uint = (value, max = 0xffffffff) =>
  Number.isSafeInteger(value) && !Object.is(value, -0) && value >= 0 && value <= max;
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
const sameSelector = (a, b) => selectorKeys.every((key) => a[key] === b[key]);

export function checkedCreatedTableDefaultInsetsSelector(input) {
  const value = record(input, selectorKeys);
  createdTableIdentity(value.identity);
  if (
    ![value.section, value.rows, value.columns].every((axis) => uint(axis)) ||
    value.rows === 0 ||
    value.columns === 0
  )
    throw Error('InvalidCreatedTableDefaultInsetsSelector');
  return Object.freeze(value);
}

function axes(input, check, error) {
  if (!Array.isArray(input) || Object.getPrototypeOf(input) !== Array.prototype) throw Error(error);
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (descriptors.length?.value !== 4 || Reflect.ownKeys(descriptors).length !== 5)
    throw Error(error);
  const values = [0, 1, 2, 3].map((key) => {
    const field = descriptors[key];
    if (!field?.enumerable || !Object.hasOwn(field, 'value') || !check(field.value))
      throw Error(error);
    return field.value;
  });
  return Object.freeze(values);
}

export { checkedOriginalTableDefaultInsetsPatch as checkedCreatedTableDefaultInsetsPatch };

export function checkedCreatedTableDefaultInsetsObservation(input) {
  const value = record(input, [...observationKeys, 'scope'], observationKeys);
  checkedCreatedTableDefaultInsetsSelector(
    Object.fromEntries(selectorKeys.map((key) => [key, value[key]])),
  );
  if (
    value.schemaVersion !== 1 ||
    !['hwp5', 'hwpx'].includes(value.format) ||
    !uint(value.historyRevision) ||
    value.readOnly !== false ||
    typeof value.lease !== 'string' ||
    !/^[1-9][0-9]{0,19}$/.test(value.lease) ||
    BigInt(value.lease) > 0xffffffffffffffffn ||
    (Object.hasOwn(value, 'scope') &&
      (typeof value.scope !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.scope)))
  )
    throw Error('InvalidCreatedTableDefaultInsetsObservation');
  value.margins = axes(
    value.margins,
    (axis) => uint(axis),
    'InvalidCreatedTableDefaultInsetsObservation',
  );
  return Object.freeze(value);
}

export function checkedCreatedTableDefaultInsetsRequest(input) {
  const value = record(input, ['before', 'patch']);
  const before = checkedCreatedTableDefaultInsetsObservation(value.before);
  if (!before.scope) throw Error('StaleCreatedTableDefaultInsetsLease');
  return Object.freeze({ before, patch: checkedOriginalTableDefaultInsetsPatch(value.patch) });
}

export function createCreatedTableDefaultInsetsApi({ wasm, memory, check, prefix }) {
  if (!['hwp5_edit', 'hwpx_edit'].includes(prefix))
    throw Error('InvalidCreatedTableDefaultInsetsFormat');
  const format = prefix === 'hwp5_edit' ? 'hwp5' : 'hwpx';
  const query = `${prefix}_created_table_default_insets`;
  const version = `${query}_version`;
  const commit = `${prefix}_set_created_table_default_insets`;
  const ptr = `${prefix}_output_ptr`,
    len = `${prefix}_output_len`,
    free = `${prefix}_output_free`;
  let retained;
  const supported = () =>
    [query, version, commit, ptr, len, free].every((name) => typeof wasm[name] === 'function') &&
    wasm[version]() === 1 &&
    typeof globalThis.crypto?.randomUUID === 'function';
  return {
    supportsCreatedTableDefaultInsets() {
      check();
      return supported();
    },
    createdTableDefaultInsets(selector) {
      check();
      retained = undefined;
      const selected = checkedCreatedTableDefaultInsetsSelector(selector);
      if (!supported()) throw Error('CreatedTableDefaultInsetsUnavailable');
      const request = encoder.encode(
        JSON.stringify({ section: selected.section, identity: selected.identity }),
      );
      let raw;
      try {
        const status = memory.withBytes(request, (pointer, length) => wasm[query](pointer, length));
        if (status !== 1) throw memory.error();
        const length = wasm[len]();
        if (!uint(length, 4096) || !length)
          throw Error('InvalidCreatedTableDefaultInsetsObservation');
        raw = checkedCreatedTableDefaultInsetsObservation(
          JSON.parse(decoder.decode(memory.copy(wasm[ptr](), length))),
        );
      } finally {
        wasm[free]();
      }
      if (raw.format !== format || Object.hasOwn(raw, 'scope') || !sameSelector(raw, selected))
        throw Error('CreatedTableDefaultInsetsOwnerMismatch');
      const before = checkedCreatedTableDefaultInsetsObservation({
        ...raw,
        scope: globalThis.crypto.randomUUID(),
      });
      retained = before;
      return before;
    },
    setCreatedTableDefaultInsets(input) {
      check();
      const { before, patch } = checkedCreatedTableDefaultInsetsRequest(input);
      if (!supported()) throw Error('CreatedTableDefaultInsetsUnavailable');
      if (
        !retained ||
        retained.scope !== before.scope ||
        observationKeys.some((key) => key !== 'margins' && retained[key] !== before[key]) ||
        retained.margins.some((axis, index) => axis !== before.margins[index])
      )
        throw Error('StaleCreatedTableDefaultInsetsLease');
      retained = undefined;
      const bytes = encoder.encode(
        JSON.stringify({ schemaVersion: 1, lease: before.lease, patch }),
      );
      return applyNativeEdit(
        memory,
        bytes,
        (pointer, length) => wasm[commit](pointer, length),
        'InvalidCreatedTableDefaultInsetsOutcome',
      );
    },
  };
}
