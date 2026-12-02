import { HWPX_CHART_SERIES_RENAME_ABI } from './abi-schema.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });
const maxWitnessBytes = 32;

export function createHwpxChartSeriesRenameApi({ wasm, memory, ready, uint, encodedText }) {
  const captures = new WeakMap();

  function supported() {
    ready();
    return (
      Object.entries(HWPX_CHART_SERIES_RENAME_ABI).every(
        ([name, signature]) =>
          typeof wasm[name] === 'function' && wasm[name].length === signature.params.length,
      ) &&
      typeof wasm.hwpx_edit_chart_series_text_max_bytes === 'function' &&
      wasm.hwpx_edit_chart_series_rename_version() === 1
    );
  }

  function nameLimit() {
    const limit = wasm.hwpx_edit_chart_series_text_max_bytes();
    if (!Number.isInteger(limit) || limit < 1 || limit > 4 * 1024 * 1024)
      throw Error('InvalidChartSeriesNameLimit');
    return limit;
  }

  return {
    supportsHwpxChartSeriesRename: supported,
    captureHwpxChartSeriesRename(section, wrapper, plotNode, seriesNode) {
      if (!supported()) throw Error('HwpxChartSeriesRenameUnavailable');
      const target = [section, wrapper, plotNode, seriesNode];
      target.forEach(uint);
      if (target.some((value) => Object.is(value, -0))) throw Error('InvalidChartSeriesAddress');
      const limit = nameLimit();
      try {
        if (wasm.hwpx_edit_chart_series_rename_capture(...target) !== 1) throw memory.error();
        const length = wasm.hwpx_edit_output_len();
        if (!Number.isInteger(length) || length < 1 || length > limit * 6 + 512)
          throw Error('InvalidChartSeriesRenameCapture');
        const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), length);
        const reply = inlineInsertRecord(JSON.parse(decoder.decode(bytes)), [
          'schemaVersion',
          'name',
          'witness',
        ]);
        const { name, witness } = reply;
        if (
          reply.schemaVersion !== 1 ||
          encodedText(name).length > limit ||
          !Array.isArray(witness) ||
          witness.length !== maxWitnessBytes ||
          witness.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)
        )
          throw Error('InvalidChartSeriesRenameCapture');
        const capture = Object.freeze({ section, wrapper, plotNode, seriesNode, name });
        captures.set(capture, { target, witness: Uint8Array.from(witness), limit });
        return capture;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    renameHwpxChartSeries(capture, input) {
      if (!supported()) throw Error('HwpxChartSeriesRenameUnavailable');
      const own = captures.get(capture);
      if (!own) throw Error('StaleChartSeriesRename');
      const { expected, value } = inlineInsertRecord(input, ['expected', 'value']);
      if (expected !== capture.name) throw Error('InvalidChartSeriesAddress');
      const bytes = encodedText(value);
      if (bytes.length > own.limit) throw Error('LimitExceeded');
      captures.delete(capture);
      let outcome;
      try {
        return memory.withBytes(own.witness, (witness, witnessSize) => {
          outcome = applyNativeEdit(
            memory,
            bytes,
            (text, textSize) =>
              wasm.hwpx_edit_chart_series_rename_apply(
                ...own.target,
                witness,
                witnessSize,
                text,
                textSize,
              ),
            'InvalidChartSeriesRenameResult',
          );
          return outcome;
        });
      } catch (error) {
        if (!outcome) throw error;
        return {
          ...outcome,
          cleanupError: error?.message || String(error),
          refreshRequired: true,
        };
      }
    },
  };
}
