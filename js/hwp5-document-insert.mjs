import { applyNativeEdit } from './native-edit-outcome.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';

// Transport validation only. Native reads the donor and owns the document and its history.
export const HWP5_DOCUMENT_INSERT_PROFILE = 'hwp5-body';
export const HWP5_DOCUMENT_INSERT_MAX_BYTES = 8 * 1024 * 1024;

function place(result, memory, output) {
  let completed = result;
  try {
    if (result.application === 'applied') {
      const value = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(output.pointer(), output.length()),
        ),
      );
      if (
        value?.schemaVersion !== 1 ||
        ![value.section, value.paragraph].every((item) => Number.isSafeInteger(item) && item >= 0)
      )
        throw Error('InvalidDocumentInsertResult');
      // The text that stood behind the caret goes on here.
      completed = {
        ...result,
        documentCaret: { section: value.section, paragraph: value.paragraph },
      };
    }
  } catch (error) {
    completed = { ...result, error: error.message, refreshRequired: true };
  } finally {
    try {
      output.free();
    } catch (error) {
      completed = { ...completed, cleanupError: error.message, refreshRequired: true };
    }
  }
  return completed;
}

export function createHwp5DocumentInsertApi({ wasm, memory, check, ready, available, encode }) {
  const supported = () => {
    check();
    try {
      return (
        available() &&
        typeof wasm.hwp5_edit_insert_document === 'function' &&
        wasm.hwp5_edit_document_insert_version?.() === 1
      );
    } catch {
      return false;
    }
  };
  return {
    supportsDocumentInsertionAbi: supported,
    /** The donor goes in at a caret of the body, with its tables, pictures and shapes. */
    insertDocument(input) {
      ready();
      if (!supported()) throw Error('DocumentInsertionUnavailable');
      const { reference, start, bytes } = inlineInsertRecord(input, [
        'reference',
        'start',
        'bytes',
      ]);
      if (!Number.isInteger(start) || start < 0 || start > 0xffffffff || Object.is(start, -0))
        throw TypeError('InvalidDocumentInsertCoordinate');
      if (!(bytes instanceof Uint8Array)) throw TypeError('InvalidDocumentInsertSource');
      if (bytes.length === 0 || bytes.length > HWP5_DOCUMENT_INSERT_MAX_BYTES)
        throw RangeError('LimitExceeded');
      let outcome;
      try {
        return memory.withBytes(encode(reference), (refPtr, refSize) => {
          outcome = place(
            applyNativeEdit(
              memory,
              bytes,
              (ptr, size) => wasm.hwp5_edit_insert_document(refPtr, refSize, start, ptr, size),
              'InvalidDocumentInsertResult',
            ),
            memory,
            {
              pointer: wasm.hwp5_edit_output_ptr,
              length: wasm.hwp5_edit_output_len,
              free: wasm.hwp5_edit_output_free,
            },
          );
          return outcome;
        });
      } catch (error) {
        if (!outcome) throw error;
        return { ...outcome, cleanupError: error?.message || String(error), refreshRequired: true };
      }
    },
  };
}
