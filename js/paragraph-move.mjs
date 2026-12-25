import { applyNativeEdit } from './native-edit-outcome.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';

// Transport validation only. Native finds the paragraph beside them and owns the history.
export const PARAGRAPH_MOVE_DIRECTIONS = Object.freeze(['up', 'down']);

function whole(value, least = 0) {
  if (!Number.isSafeInteger(value) || value < least || value > 0xffffffff || Object.is(value, -0))
    throw Error('InvalidParagraphMoveInteger');
  return value;
}
function downward(direction) {
  const index = PARAGRAPH_MOVE_DIRECTIONS.indexOf(direction);
  if (index < 0) throw Error('InvalidParagraphMoveDirection');
  return index;
}

/** The new order number of the first paragraph, in `content.paragraphs` of the reply. */
export const checkedMovedParagraph = (input) => whole(input);

function outcome(result, memory, output, first) {
  let completed = result;
  try {
    if (result.application === 'applied') {
      const value = JSON.parse(
        new TextDecoder('utf-8', { fatal: true }).decode(
          memory.copy(output.pointer(), output.length()),
        ),
      );
      if (value?.schemaVersion !== 1) throw Error('InvalidParagraphMoveResult');
      completed = { ...result, movedParagraph: whole(value.paragraph - first) };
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
      typeof wasm[`${prefix}_edit_move_paragraphs`] === 'function' &&
      wasm[`${prefix}_edit_paragraph_move_version`]?.() === 1
    );
  } catch {
    return false;
  }
};

export function createHwpxParagraphMoveApi({ wasm, memory, check }) {
  const available = () => {
    check();
    return supported(wasm, 'hwpx');
  };
  return {
    supportsParagraphMoveAbi: available,
    /** Paragraphs count from zero, as in the display content. */
    moveParagraphs(input) {
      check();
      const p = inlineInsertRecord(input, ['direction', 'section', 'paragraph', 'count']);
      const values = [
        whole(p.section),
        whole(p.paragraph) + 1,
        whole(p.count, 1),
        downward(p.direction),
      ];
      if (!available()) throw Error('ParagraphMoveUnavailable');
      return outcome(
        applyNativeEdit(
          memory,
          new Uint8Array(1),
          () => wasm.hwpx_edit_move_paragraphs(...values),
          'InvalidParagraphMoveResult',
        ),
        memory,
        outputOf(wasm, 'hwpx'),
        1,
      );
    },
  };
}

export function createHwp5ParagraphMoveApi({ wasm, memory, check, ready, available, encode }) {
  const enabled = () => {
    check();
    return available() && supported(wasm, 'hwp5');
  };
  return {
    supportsParagraphMoveAbi: enabled,
    moveParagraphs(input) {
      ready();
      if (!enabled()) throw Error('ParagraphMoveUnavailable');
      const p = inlineInsertRecord(input, ['direction', 'reference', 'count']);
      const count = whole(p.count, 1),
        down = downward(p.direction);
      return outcome(
        applyNativeEdit(
          memory,
          encode(p.reference),
          (ptr, size) => wasm.hwp5_edit_move_paragraphs(ptr, size, count, down),
          'InvalidParagraphMoveResult',
        ),
        memory,
        outputOf(wasm, 'hwp5'),
        0,
      );
    },
  };
}
