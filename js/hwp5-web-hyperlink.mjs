import { applyNativeEdit } from './native-edit-outcome.mjs';
import { ownObjectGeometryRecord as record } from './object-geometry-edit.mjs';

const names = {
  version: 'hwp5_edit_web_hyperlink_version',
  query: 'hwp5_edit_web_hyperlink',
  retarget: 'hwp5_edit_retarget_web_hyperlink',
  insert: 'hwp5_edit_insert_web_hyperlink',
};
const utf8 = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const isUint = (value) =>
  Number.isInteger(value) && !Object.is(value, -0) && value >= 0 && value <= 0xffffffff;
const invalid = () => {
  throw Error('InvalidHwp5WebHyperlink');
};

export function createHwp5WebHyperlinkApi({ wasm, memory, check, output, referenceWire }) {
  const witnesses = new WeakSet();
  function supportsWebHyperlink() {
    check();
    return (
      Object.values(names).every((name) => typeof wasm[name] === 'function') &&
      wasm[names.version]() === 1
    );
  }
  function ready() {
    if (!supportsWebHyperlink()) throw Error('Hwp5WebHyperlinkUnavailable');
  }
  function write(operation, request) {
    if (
      typeof request.address !== 'string' ||
      request.address.length === 0 ||
      request.address.length > 2048
    )
      invalid();
    const bytes = encoder.encode(JSON.stringify({ ...request, schemaVersion: 1 }));
    if (bytes.length > 16384) throw RangeError('LimitExceeded');
    return applyNativeEdit(
      memory,
      bytes,
      (ptr, size) => wasm[names[operation]](ptr, size),
      'InvalidHwp5WebHyperlinkResult',
    );
  }
  function supportsWebHyperlinkDiscovery() {
    return (
      supportsWebHyperlink() && typeof wasm.hwp5_edit_web_hyperlink_at_selection === 'function'
    );
  }
  function observation(bytes, section, controlNode) {
    if (bytes.length === 0 || bytes.length > 16384) invalid();
    const decoded = JSON.parse(utf8.decode(bytes));
    if (decoded === null && controlNode === undefined) return null;
    const value = record(decoded, [
      'schemaVersion',
      'format',
      'section',
      'controlNode',
      'address',
      'viewEpoch',
      'historyRevision',
    ]);
    const epoch = record(value.viewEpoch, ['lo', 'hi']);
    if (
      value.schemaVersion !== 1 ||
      value.format !== 'hwp5' ||
      value.section !== section ||
      !isUint(value.controlNode) ||
      (controlNode !== undefined && value.controlNode !== controlNode) ||
      typeof value.address !== 'string' ||
      value.address.length === 0 ||
      value.address.length > 2048 ||
      !isUint(epoch.lo) ||
      !isUint(epoch.hi) ||
      (epoch.lo === 0 && epoch.hi === 0) ||
      !isUint(value.historyRevision)
    )
      invalid();
    const witness = Object.freeze({ ...value, viewEpoch: Object.freeze(epoch) });
    witnesses.add(witness);
    return witness;
  }
  return {
    supportsWebHyperlink,
    supportsWebHyperlinkDiscovery,
    webHyperlink(section, controlNode) {
      ready();
      if (!isUint(section) || !isUint(controlNode)) invalid();
      const { bytes } = output(() => wasm[names.query](section, controlNode));
      return observation(bytes, section, controlNode);
    },
    webHyperlinkAtSelection(request) {
      ready();
      if (!supportsWebHyperlinkDiscovery()) throw Error('Hwp5WebHyperlinkUnavailable');
      const { reference, startUnit, endUnit } = record(request, [
        'reference',
        'startUnit',
        'endUnit',
      ]);
      if (!isUint(startUnit) || !isUint(endUnit) || startUnit > endUnit) invalid();
      const wire = referenceWire(reference);
      if (wire.kind !== 'original') invalid();
      const data = encoder.encode(
        JSON.stringify({ schemaVersion: 1, reference: wire, startUnit, endUnit }),
      );
      const { bytes } = memory.withBytes(data, (ptr, len) =>
        output(() => wasm.hwp5_edit_web_hyperlink_at_selection(ptr, len)),
      );
      return observation(bytes, wire.section);
    },
    retargetWebHyperlink(request) {
      ready();
      const { witness, address } = record(request, ['witness', 'address']);
      if (!witnesses.has(witness)) invalid();
      return write('retarget', { witness, address });
    },
    insertWebHyperlink(request) {
      ready();
      const { reference, startUnit, endUnit, label, address } = record(request, [
        'reference',
        'startUnit',
        'endUnit',
        'label',
        'address',
      ]);
      if (
        !isUint(startUnit) ||
        !isUint(endUnit) ||
        startUnit > endUnit ||
        typeof label !== 'string' ||
        label.length === 0 ||
        label.length > 4096 ||
        /[\ud800-\udfff]/u.test(label)
      )
        invalid();
      const wire = referenceWire(reference);
      if (wire.kind !== 'original') invalid();
      return write('insert', { reference: wire, startUnit, endUnit, label, address });
    },
  };
}
