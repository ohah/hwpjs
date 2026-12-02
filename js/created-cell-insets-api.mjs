import { CREATED_CELL_INSETS_ABI } from './abi-schema.mjs';
import { ownObjectGeometryRecord } from './object-geometry-edit.mjs';
import { checkedCellInsetsPatch } from './original-cell-insets.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });
const encoder = new TextEncoder();
const uint = (n) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff && !Object.is(n, -0);
const axes = (values) =>
  Array.isArray(values) && values.length === 4 && values.every((n) => uint(n) && n <= 32767);
const packed = (value) => encoder.encode(JSON.stringify(value));

export function createCreatedCellInsetsApi({ wasm, memory, ready, prefix }) {
  const captures = new WeakMap();
  const signatures = Object.entries(CREATED_CELL_INSETS_ABI).filter(([name]) =>
    name.startsWith(prefix + '_'),
  );
  const exportName = (suffix) => prefix + '_' + suffix;
  const supported = () => {
    ready();
    return (
      signatures.length > 0 &&
      signatures.every(
        ([name, { params }]) =>
          typeof wasm[name] === 'function' && wasm[name].length === params.length,
      ) &&
      wasm[exportName('created_cell_insets_version')]() === 1
    );
  };
  return {
    supportsCreatedCellInsets: supported,
    observeCreatedCellInsets(input) {
      if (!supported()) throw Error('CreatedCellInsetsUnavailable');
      const address = ownObjectGeometryRecord(input, ['section', 'identity', 'row', 'column']);
      const { section, identity, row, column } = address;
      if (
        ![section, row, column].every(uint) ||
        typeof identity !== 'string' ||
        !/^[1-9][0-9]{0,19}$/u.test(identity) ||
        /\s/u.test(identity) ||
        BigInt(identity) > 0xffffffffffffffffn
      )
        throw Error('InvalidCreatedCellInsetsTarget');
      const raw = memory.withBytes(packed(address), (ptr, len) => {
        try {
          if (wasm[exportName('created_cell_insets_observe')](ptr, len) !== 1) throw memory.error();
          const size = wasm[exportName('output_len')]();
          if (!uint(size) || size === 0 || size > 1024)
            throw Error('InvalidCreatedCellInsetsReply');
          return JSON.parse(decoder.decode(memory.copy(wasm[exportName('output_ptr')](), size)));
        } finally {
          wasm[exportName('output_free')]();
        }
      });
      const {
        witness,
        frame,
        source,
        effective,
        table_defaults: tableDefaults = [0, 0, 0, 0],
      } = raw;
      if (
        !witness ||
        !frame ||
        !source ||
        typeof source.use_cell !== 'boolean' ||
        !axes(source.cell) ||
        !axes(effective) ||
        !axes(tableDefaults) ||
        !effective.every(
          (value, index) => value === (source.use_cell ? source.cell[index] : tableDefaults[index]),
        ) ||
        !uint(frame.width) ||
        !uint(frame.height) ||
        frame.width <= effective[0] + effective[1] ||
        frame.height <= effective[2] + effective[3]
      )
        throw Error('InvalidCreatedCellInsetsReply');
      const capture = Object.freeze({
        address: Object.freeze(address),
        frame: Object.freeze(frame),
        expected: Object.freeze({ useCell: source.use_cell, cell: Object.freeze(source.cell) }),
        effective: Object.freeze(effective),
        ...(Object.hasOwn(raw, 'table_defaults')
          ? { tableDefaults: Object.freeze(tableDefaults) }
          : {}),
      });
      captures.set(capture, witness);
      return capture;
    },
    editCreatedCellInsets(capture, input) {
      if (!supported()) throw Error('CreatedCellInsetsUnavailable');
      const witness = captures.get(capture);
      if (!witness) throw Error('StaleCreatedCellInsets');
      const patch = checkedCellInsetsPatch(input);
      const bytes = packed({
        ...capture.address,
        witness,
        expected: capture.frame,
        insets: {
          expected: { use_cell: capture.expected.useCell, cell: capture.expected.cell },
          patch,
        },
      });
      captures.delete(capture);
      return applyNativeEdit(
        memory,
        bytes,
        wasm[exportName('set_created_cell_insets')],
        'InvalidCreatedCellInsetsResult',
      );
    },
  };
}
