import { ownObjectGeometryRecord } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const maxCaptureBytes = 256;
const maxLeaseKey = '18446744073709551615';

function checkedIndex(value, label) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    throw Error(`Invalid${label}DeletionTarget`);
  return value;
}

export function createChartObjectDeleteApi(input) {
  const api = createObjectDeleteApi(input, 'chart', 'Chart');
  return {
    supportsChartDeletionAbi: api.supported,
    supportsHwp5CellChartDeletionAbi() {
      if (input.format !== 'hwp5' || !api.supported()) return false;
      try {
        const version = input.wasm.hwp5_edit_cell_chart_delete_version;
        return typeof version === 'function' && version.length === 0 && version() === 1;
      } catch {
        return false;
      }
    },
    deleteChartObject: api.remove,
  };
}

export function createHwp5TableDeleteApi(input) {
  const api = createObjectDeleteApi({ ...input, format: 'hwp5' }, 'table', 'Table');
  return { supportsHwp5TableDeletionAbi: api.supported, deleteHwp5Table: api.remove };
}

export function createHwpxTableDeleteApi(input) {
  const api = createObjectDeleteApi({ ...input, format: 'hwpx' }, 'table', 'Table');
  return { supportsHwpxTableDeletionAbi: api.supported, deleteHwpxTable: api.remove };
}

export function createGeneratedTableDeleteApi(input) {
  const api = createObjectDeleteApi(input, 'created_table', 'CreatedTable', true);
  return { supportsCreatedTableDeletionAbi: api.supported, deleteCreatedTable: api.remove };
}

function createObjectDeleteApi({ format, wasm, memory, check }, kind, label, authored = false) {
  const prefix = format + '_edit_';
  const version = prefix + `${kind}_delete_version`;
  const capture = prefix + `${kind}_delete_capture`;
  const apply = prefix + `delete_${kind}`;
  const outputPtr = prefix + 'output_ptr';
  const outputLen = prefix + 'output_len';
  const outputFree = prefix + 'output_free';
  const signature = (name, length) =>
    typeof wasm[name] === 'function' && wasm[name].length === length;

  function supported() {
    check();
    return (
      signature(version, 0) &&
      signature(capture, 2) &&
      signature(apply, 2) &&
      signature(outputPtr, 0) &&
      signature(outputLen, 0) &&
      signature(outputFree, 0) &&
      wasm[version]() === 1
    );
  }

  return {
    supported,
    remove(section, objectNode) {
      if (!supported()) throw Error(`${label}DeletionUnavailable`);
      const sectionIndex = checkedIndex(section, label);
      let address;
      if (authored) {
        if (
          typeof objectNode !== 'string' ||
          !/^[1-9][0-9]{0,19}$/u.test(objectNode) ||
          /\s/u.test(objectNode) ||
          (objectNode.length === 20 && objectNode > maxLeaseKey)
        )
          throw Error('InvalidCreatedTableDeletionTarget');
        address = encoder.encode(JSON.stringify({ section: sectionIndex, identity: objectNode }));
      } else {
        checkedIndex(objectNode, label);
      }
      let leaseKey;
      try {
        const status = address
          ? memory.withBytes(address, wasm[capture])
          : wasm[capture](sectionIndex, objectNode);
        if (status !== 1) throw memory.error();
        const length = wasm[outputLen]();
        if (!Number.isInteger(length) || length <= 0 || length > maxCaptureBytes)
          throw Error(`Invalid${label}DeletionCapture`);
        const reply = ownObjectGeometryRecord(
          JSON.parse(decoder.decode(memory.copy(wasm[outputPtr](), length))),
          ['schemaVersion', 'leaseKey'],
        );
        leaseKey = reply.leaseKey;
        if (
          reply.schemaVersion !== 1 ||
          typeof leaseKey !== 'string' ||
          !/^[1-9][0-9]{0,19}$/u.test(leaseKey) ||
          /\s/u.test(leaseKey) ||
          (leaseKey.length === 20 && leaseKey > maxLeaseKey)
        )
          throw Error(`Invalid${label}DeletionCapture`);
      } finally {
        wasm[outputFree]();
      }
      return applyNativeEdit(
        memory,
        encoder.encode(JSON.stringify({ schemaVersion: 1, leaseKey })),
        (ptr, length) => wasm[apply](ptr, length),
        `Invalid${label}DeletionResult`,
      );
    },
  };
}
