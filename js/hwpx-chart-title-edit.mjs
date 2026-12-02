import { HWPX_CHART_TITLE_EDIT_ABI } from './abi-schema.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import { checkedHwpxChartCreateTitle } from './hwpx-inline-object-insert.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const encoder = new TextEncoder();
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

  function presenceSupported() {
    return (
      [
        ['version', 0],
        ['capture', 2],
        ['apply', 6],
      ].every(([name, arity]) => {
        const fn = wasm['hwpx_edit_chart_title_presence_' + name];
        return typeof fn === 'function' && fn.length === arity;
      }) && wasm.hwpx_edit_chart_title_presence_version() === 1
    );
  }

  function captureTitle(section, wrapper, limit, presence) {
    try {
      const action = presence
        ? wasm.hwpx_edit_chart_title_presence_capture
        : wasm.hwpx_edit_chart_title_capture;
      if (action(section, wrapper) !== 1) {
        const error = memory.error();
        if (presence && error.message === 'UnsupportedChartTitlePresence') return null;
        throw error;
      }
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
        (!(presence && title === null) && encodedText(title).length > limit) ||
        !Array.isArray(witness) ||
        witness.length !== 32 ||
        witness.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)
      )
        throw Error('InvalidChartTitleCapture');
      const capture = Object.freeze({
        section,
        wrapper,
        title,
        maxBytes: limit,
        ...(presence ? { titleCanChangePresence: true } : {}),
      });
      captures.set(capture, { witness: Uint8Array.from(witness), presence });
      return capture;
    } finally {
      wasm.hwpx_edit_output_free();
    }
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
      if (presenceSupported()) {
        const capture = captureTitle(section, wrapper, limit, true);
        if (capture) return capture;
      }
      return captureTitle(section, wrapper, limit, false);
    },
    editHwpxChartTitle(capture, input) {
      if (!supported()) throw Error('HwpxChartTitleEditUnavailable');
      const own = captures.get(capture);
      if (!own) throw Error('StaleChartTitleCapture');
      if (own.presence && !presenceSupported()) throw Error('HwpxChartTitleEditUnavailable');
      const { expected, value } = inlineInsertRecord(input, ['expected', 'value']);
      if (expected !== capture.title) throw Error('ChartTitleExpectedMismatch');
      if (value === null && !own.presence) throw Error('ChartTitlePresenceUnavailable');
      if (expected === null && value !== null) checkedHwpxChartCreateTitle(value);
      const textBytes = value === null ? null : encodedText(value);
      if (textBytes && textBytes.length > capture.maxBytes) throw Error('LimitExceeded');
      const bytes = own.presence ? encoder.encode(JSON.stringify({ expected, value })) : textBytes;
      const apply = own.presence
        ? wasm.hwpx_edit_chart_title_presence_apply
        : wasm.hwpx_edit_chart_title_apply;
      captures.delete(capture);
      let outcome;
      try {
        return memory.withBytes(own.witness, (witnessPtr, witnessLen) => {
          outcome = applyNativeEdit(
            memory,
            bytes,
            (titlePtr, titleLen) =>
              apply(capture.section, capture.wrapper, witnessPtr, witnessLen, titlePtr, titleLen),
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
