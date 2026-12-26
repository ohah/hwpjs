import { applyNativeEdit } from './native-edit-outcome.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import { OBJECT_SOURCE_MAX_BYTES } from './hwpx-document-insert.mjs';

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
    /** The document as it would be saved, with the numbers that name one object in it. */
    copyObject({ reference, start }) {
      ready();
      if (typeof wasm.hwp5_edit_copy_object !== 'function') throw Error('ObjectPasteUnavailable');
      if (!Number.isInteger(start) || start < 0 || start > 0xffffffff)
        throw TypeError('InvalidDocumentInsertCoordinate');
      const copied = memory.withBytes(encode(reference), (refPtr, refSize) => {
        if (wasm.hwp5_edit_copy_object(refPtr, refSize, start) !== 1) throw memory.error();
        try {
          return memory.copy(wasm.hwp5_edit_output_ptr(), wasm.hwp5_edit_output_len());
        } finally {
          wasm.hwp5_edit_output_free();
        }
      });
      const numbers = new DataView(copied.buffer, copied.byteOffset, 12);
      const [section, paragraph, unit] = [0, 4, 8].map((at) => numbers.getUint32(at, true));
      return { object: { section, paragraph, unit }, bytes: copied.slice(12) };
    },
    /** The donor goes in at a caret of the body, with its tables, pictures and shapes. */
    insertDocument(input) {
      ready();
      if (!supported()) throw Error('DocumentInsertionUnavailable');
      const { reference, start, bytes, object } = inlineInsertRecord(input, [
        'reference',
        'start',
        'bytes',
        ...(Object.hasOwn(input, 'object') ? ['object'] : []),
      ]);
      if (!Number.isInteger(start) || start < 0 || start > 0xffffffff || Object.is(start, -0))
        throw TypeError('InvalidDocumentInsertCoordinate');
      if (!(bytes instanceof Uint8Array)) throw TypeError('InvalidDocumentInsertSource');
      if (
        bytes.length === 0 ||
        bytes.length > (object ? OBJECT_SOURCE_MAX_BYTES : HWP5_DOCUMENT_INSERT_MAX_BYTES)
      )
        throw RangeError('LimitExceeded');
      if (object && typeof wasm.hwp5_edit_paste_object !== 'function')
        throw Error('ObjectPasteUnavailable');
      let outcome;
      try {
        return memory.withBytes(encode(reference), (refPtr, refSize) => {
          outcome = place(
            applyNativeEdit(
              memory,
              bytes,
              (ptr, size) =>
                object
                  ? wasm.hwp5_edit_paste_object(
                      refPtr,
                      refSize,
                      start,
                      object.section,
                      object.paragraph,
                      object.unit,
                      ptr,
                      size,
                    )
                  : wasm.hwp5_edit_insert_document(refPtr, refSize, start, ptr, size),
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
