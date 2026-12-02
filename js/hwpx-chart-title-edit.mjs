import { HWPX_CHART_TITLE_EDIT_ABI } from './abi-schema.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const decoder = new TextDecoder('utf-8', { fatal: true });

export function createHwpxChartTitleEditApi({ wasm, memory, ready, uint, encodedText }) {
  const captures = new WeakMap();

  function supported() {
    ready();
    return (
      Object.entries(HWPX_CHART_TITLE_EDIT_ABI).every(
        ([name, signature]) =>
          typeof wasm[name] === 'function' && wasm[name].length === signature.params.length,
      ) &&
      typeof wasm.hwpx_edit_chart_rich_text_max_bytes === 'function' &&
      wasm.hwpx_edit_chart_title_version() === 1
    );
  }

  return {
    supportsHwpxChartTitleEdit: supported,
    captureHwpxChartTitle(section, wrapper) {
      if (!supported()) throw Error('HwpxChartTitleEditUnavailable');
      for (const value of [section, wrapper]) {
        uint(value);
        if (Object.is(value, -0)) throw Error('InvalidChartTitleAddress');
      }
      const limit = wasm.hwpx_edit_chart_rich_text_max_bytes();
      if (!Number.isInteger(limit) || limit < 1 || limit > 4 * 1024 * 1024)
        throw Error('InvalidChartTitleLimit');
      try {
        if (wasm.hwpx_edit_chart_title_capture(section, wrapper) !== 1) throw memory.error();
        const length = wasm.hwpx_edit_output_len();
        if (!Number.isInteger(length) || length < 1 || length > limit * 6 + 512)
          throw Error('InvalidChartTitleCapture');
        const bytes = memory.copy(wasm.hwpx_edit_output_ptr(), length);
        const { schemaVersion, title, witness } = inlineInsertRecord(
          JSON.parse(decoder.decode(bytes)),
          ['schemaVersion', 'title', 'witness'],
        );
        if (
          schemaVersion !== 1 ||
          encodedText(title).length > limit ||
          !Array.isArray(witness) ||
          witness.length !== 32 ||
          witness.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)
        )
          throw Error('InvalidChartTitleCapture');
        const capture = Object.freeze({ section, wrapper, title, maxBytes: limit });
        captures.set(capture, Uint8Array.from(witness));
        return capture;
      } finally {
        wasm.hwpx_edit_output_free();
      }
    },
    editHwpxChartTitle(capture, input) {
      if (!supported()) throw Error('HwpxChartTitleEditUnavailable');
      const witnessBytes = captures.get(capture);
      if (!witnessBytes) throw Error('StaleChartTitleCapture');
      const { expected, value } = inlineInsertRecord(input, ['expected', 'value']);
      if (expected !== capture.title) throw Error('ChartTitleExpectedMismatch');
      const bytes = encodedText(value);
      if (bytes.length > capture.maxBytes) throw Error('LimitExceeded');
      captures.delete(capture);
      let outcome;
      try {
        return memory.withBytes(witnessBytes, (witnessPtr, witnessLen) => {
          outcome = applyNativeEdit(
            memory,
            bytes,
            (titlePtr, titleLen) =>
              wasm.hwpx_edit_chart_title_apply(
                capture.section,
                capture.wrapper,
                witnessPtr,
                witnessLen,
                titlePtr,
                titleLen,
              ),
            'InvalidChartTitleEditResult',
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
