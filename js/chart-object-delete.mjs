import { ownObjectGeometryRecord } from './object-geometry-edit.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const maxCaptureBytes = 256;
const maxLeaseKey = '18446744073709551615';

function checkedIndex(value) {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    throw Error('InvalidChartDeletionTarget');
  return value;
}

export function createChartObjectDeleteApi({ format, wasm, memory, check }) {
  const prefix = format + '_edit_';
  const version = prefix + 'chart_delete_version';
  const capture = prefix + 'chart_delete_capture';
  const apply = prefix + 'delete_chart';
  const outputPtr = prefix + 'output_ptr';
  const outputLen = prefix + 'output_len';
  const outputFree = prefix + 'output_free';
  const signature = (name, length) =>
    typeof wasm[name] === 'function' && wasm[name].length === length;

  function supportsChartDeletionAbi() {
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
    supportsChartDeletionAbi,
    deleteChartObject(section, objectNode) {
      if (!supportsChartDeletionAbi()) throw Error('ChartDeletionUnavailable');
      const sectionIndex = checkedIndex(section);
      const nodeIndex = checkedIndex(objectNode);
      let leaseKey;
      try {
        if (wasm[capture](sectionIndex, nodeIndex) !== 1) throw memory.error();
        const length = wasm[outputLen]();
        if (!Number.isInteger(length) || length <= 0 || length > maxCaptureBytes)
          throw Error('InvalidChartDeletionCapture');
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
          throw Error('InvalidChartDeletionCapture');
      } finally {
        wasm[outputFree]();
      }
      return applyNativeEdit(
        memory,
        encoder.encode(JSON.stringify({ schemaVersion: 1, leaseKey })),
        (ptr, length) => wasm[apply](ptr, length),
        'InvalidChartDeletionResult',
      );
    },
  };
}
