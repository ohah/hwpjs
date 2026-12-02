import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';
import { nativeDocumentParagraph } from './document-text-coordinates.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const selectorKeys = ['section', 'paragraph', 'tableNode', 'rows', 'columns'];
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

export function checkedOriginalTableDefaultInsetsSelector(input) {
  const value = record(input, selectorKeys);
  if (!selectorKeys.every((key) => uint(value[key])) || value.rows === 0 || value.columns === 0)
    throw Error('InvalidOriginalTableDefaultInsetsSelector');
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

export function checkedOriginalTableDefaultInsetsPatch(input) {
  const error = 'InvalidOriginalTableDefaultInsetsPatch';
  const patch = axes(input, (value) => value === null || uint(value, 32767), error);
  if (patch.every((value) => value === null)) throw Error(error);
  return patch;
}

export function checkedOriginalTableDefaultInsetsObservation(input) {
  const value = record(input, [...observationKeys, 'scope'], observationKeys);
  checkedOriginalTableDefaultInsetsSelector(
    Object.fromEntries(selectorKeys.map((key) => [key, value[key]])),
  );
  if (
    value.schemaVersion !== 1 ||
    !['hwp5', 'hwpx'].includes(value.format) ||
    !uint(value.historyRevision) ||
    typeof value.readOnly !== 'boolean' ||
    (value.readOnly
      ? value.lease !== null || Object.hasOwn(value, 'scope')
      : typeof value.lease !== 'string' ||
        !/^[1-9][0-9]{0,19}$/.test(value.lease) ||
        BigInt(value.lease) > 0xffffffffffffffffn) ||
    (Object.hasOwn(value, 'scope') &&
      (typeof value.scope !== 'string' ||
        !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value.scope)))
  )
    throw Error('InvalidOriginalTableDefaultInsetsObservation');
  value.margins = axes(
    value.margins,
    (axis) => uint(axis),
    'InvalidOriginalTableDefaultInsetsObservation',
  );
  return Object.freeze(value);
}

export function checkedOriginalTableDefaultInsetsRequest(input) {
  const value = record(input, ['before', 'patch']);
  const before = checkedOriginalTableDefaultInsetsObservation(value.before);
  if (before.readOnly || !before.scope) throw Error('OriginalTableDefaultInsetsReadOnly');
  return Object.freeze({ before, patch: checkedOriginalTableDefaultInsetsPatch(value.patch) });
}

export function createOriginalTableDefaultInsetsApi({ wasm, memory, check, prefix }) {
  if (!['hwp5_edit', 'hwpx_edit'].includes(prefix))
    throw Error('InvalidOriginalTableDefaultInsetsFormat');
  const format = prefix === 'hwp5_edit' ? 'hwp5' : 'hwpx';
  const query = `${prefix}_original_table_default_insets`;
  const version = `${query}_version`;
  const commit = `${prefix}_set_original_table_default_insets`;
  const ptr = `${prefix}_output_ptr`,
    len = `${prefix}_output_len`,
    free = `${prefix}_output_free`;
  let retained;
  const supported = () =>
    [query, version, commit, ptr, len, free].every((name) => typeof wasm[name] === 'function') &&
    wasm[version]() === 1 &&
    typeof globalThis.crypto?.randomUUID === 'function';
  return {
    supportsOriginalTableDefaultInsets() {
      check();
      return supported();
    },
    originalTableDefaultInsets(selector) {
      check();
      retained = undefined;
      const selected = checkedOriginalTableDefaultInsetsSelector(selector);
      const paragraph = nativeDocumentParagraph(format, selected.paragraph);
      if (paragraph === undefined) throw Error('InvalidOriginalTableDefaultInsetsSelector');
      if (!supported()) throw Error('OriginalTableDefaultInsetsUnavailable');
      let raw;
      try {
        if (wasm[query](selected.section, paragraph) !== 1) throw memory.error();
        const length = wasm[len]();
        if (!uint(length, 4096) || !length)
          throw Error('InvalidOriginalTableDefaultInsetsObservation');
        raw = checkedOriginalTableDefaultInsetsObservation(
          JSON.parse(decoder.decode(memory.copy(wasm[ptr](), length))),
        );
      } finally {
        wasm[free]();
      }
      if (
        raw.format !== format ||
        Object.hasOwn(raw, 'scope') ||
        !sameSelector(raw, { ...selected, paragraph })
      )
        throw Error('OriginalTableDefaultInsetsOwnerMismatch');
      const before = checkedOriginalTableDefaultInsetsObservation({
        ...raw,
        paragraph: selected.paragraph,
        ...(raw.readOnly ? {} : { scope: globalThis.crypto.randomUUID() }),
      });
      if (!before.readOnly) retained = before;
      return before;
    },
    setOriginalTableDefaultInsets(input) {
      check();
      const { before, patch } = checkedOriginalTableDefaultInsetsRequest(input);
      if (!supported()) throw Error('OriginalTableDefaultInsetsUnavailable');
      if (
        !retained ||
        retained.scope !== before.scope ||
        observationKeys.some((key) => key !== 'margins' && retained[key] !== before[key]) ||
        retained.margins.some((axis, index) => axis !== before.margins[index])
      )
        throw Error('StaleOriginalTableDefaultInsetsLease');
      retained = undefined;
      const bytes = encoder.encode(
        JSON.stringify({ schemaVersion: 1, lease: before.lease, patch }),
      );
      return applyNativeEdit(
        memory,
        bytes,
        (pointer, length) => wasm[commit](pointer, length),
        'InvalidOriginalTableDefaultInsetsOutcome',
      );
    },
  };
}
