import { applyNativeEdit } from './native-edit-outcome.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';

// Transport validation only. Native finds the field and owns the document and its history.
// 'page-area' is the header or footer that holds the place.
export const FIELD_REMOVE_KINDS = Object.freeze(['memo', 'hyperlink', 'page-area']);

function unit(value) {
  if (!Number.isSafeInteger(value) || value < 0 || value > 0xffffffff || Object.is(value, -0))
    throw Error('InvalidFieldRemovalInteger');
  return value;
}
function code(kind) {
  const index = FIELD_REMOVE_KINDS.indexOf(kind);
  if (index < 0) throw Error('InvalidFieldRemovalKind');
  return index;
}

/** Where the field began, in `content.paragraphs` of the reply. */
export function checkedFieldPlace(input) {
  const {
    section,
    paragraph,
    unit: at,
  } = inlineInsertRecord(input, ['section', 'paragraph', 'unit']);
  return { section: unit(section), paragraph: unit(paragraph), unit: unit(at) };
}

function outcome(result, memory, output, first) {
  let completed = result;
  try {
    if (result.application === 'applied') {
      const value = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(output.pointer(), output.length()),
        ),
      );
      if (value?.schemaVersion !== 1) throw Error('InvalidFieldRemovalResult');
      const { paragraph, ...place } = checkedFieldPlace(value.place);
      completed = {
        ...result,
        fieldPlace: checkedFieldPlace({ ...place, paragraph: paragraph - first }),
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

const outputOf = (wasm, prefix) => ({
  pointer: wasm[`${prefix}_edit_output_ptr`],
  length: wasm[`${prefix}_edit_output_len`],
  free: wasm[`${prefix}_edit_output_free`],
});
const supported = (wasm, prefix) => {
  try {
    return (
      typeof wasm[`${prefix}_edit_remove_field`] === 'function' &&
      wasm[`${prefix}_edit_field_remove_version`]?.() === 1
    );
  } catch {
    return false;
  }
};

export function createHwpxFieldRemoveApi({ wasm, memory, check }) {
  const available = () => {
    check();
    return supported(wasm, 'hwpx');
  };
  return {
    supportsFieldRemovalAbi: available,
    /** Paragraphs count from zero, as in the display content. */
    removeField(input) {
      check();
      const p = inlineInsertRecord(input, ['kind', 'section', 'paragraph', 'start', 'end']);
      const values = [
        code(p.kind),
        unit(p.section),
        unit(p.paragraph) + 1,
        unit(p.start),
        unit(p.end),
      ];
      if (!available()) throw Error('FieldRemovalUnavailable');
      return outcome(
        applyNativeEdit(
          memory,
          new Uint8Array(1),
          () => wasm.hwpx_edit_remove_field(...values),
          'InvalidFieldRemovalResult',
        ),
        memory,
        outputOf(wasm, 'hwpx'),
        1,
      );
    },
  };
}

export function createHwp5FieldRemoveApi({ wasm, memory, check, ready, available, encode }) {
  const enabled = () => {
    check();
    return available() && supported(wasm, 'hwp5');
  };
  return {
    supportsFieldRemovalAbi: enabled,
    removeField(input) {
      ready();
      if (!enabled()) throw Error('FieldRemovalUnavailable');
      const p = inlineInsertRecord(input, ['kind', 'reference', 'start']);
      const kind = code(p.kind),
        start = unit(p.start);
      return outcome(
        applyNativeEdit(
          memory,
          encode(p.reference),
          (ptr, size) => wasm.hwp5_edit_remove_field(ptr, size, kind, start),
          'InvalidFieldRemovalResult',
        ),
        memory,
        outputOf(wasm, 'hwp5'),
        0,
      );
    },
  };
}
