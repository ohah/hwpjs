import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';
import { applyNativeEdit } from './native-edit-outcome.mjs';

const encoder = new TextEncoder();
const uint = (value, max) =>
  Number.isSafeInteger(value) && value >= 0 && value <= max && !Object.is(value, -0);

export function checkedHwp5NoteInsertOptions(input) {
  const { body, resources } = inlineInsertRecord(input, ['body', 'resources']);
  const { paragraph, character, style } = inlineInsertRecord(resources, [
    'paragraph',
    'character',
    'style',
  ]);
  if (
    !uint(paragraph, 0xffff) ||
    !uint(character, 0xffffffff) ||
    !uint(style, 0xff) ||
    typeof body !== 'string' ||
    !body.isWellFormed() ||
    body.length > 1024 * 1024 ||
    // eslint-disable-next-line no-control-regex -- Only LF and CRLF separate plain paragraphs.
    /[\u0000-\u0009\u000b\u000c\u000e-\u001f]|\r(?!\n)/u.test(body) ||
    encoder.encode(body).length > 1024 * 1024
  )
    throw Error('InvalidHwp5NoteInsertOptions');
  return { body, resources: { paragraph, character, style } };
}

export function createHwp5NoteInsertApi({ wasm, memory, check, ready, available, encode }) {
  function supportsNoteCreationAbi() {
    check();
    return (
      available() &&
      typeof wasm.hwp5_edit_insert_note === 'function' &&
      typeof wasm.hwp5_edit_note_insert_profile_version === 'function' &&
      wasm.hwp5_edit_note_insert_profile_version() === 1
    );
  }
  function supportsNoteDeletionAbi() {
    check();
    return (
      available() &&
      typeof wasm.hwp5_edit_delete_note === 'function' &&
      typeof wasm.hwp5_edit_note_delete_profile_version === 'function' &&
      wasm.hwp5_edit_note_delete_profile_version() === 1
    );
  }
  return {
    supportsNoteCreationAbi,
    supportsNoteDeletionAbi,
    supportsIndependentNoteSections() {
      check();
      return wasm.hwp5_edit_note_section_scope_version?.() === 1;
    },
    deleteNote(input) {
      ready();
      if (!supportsNoteDeletionAbi()) throw Error('NoteDeletionUnavailable');
      const { reference, start } = inlineInsertRecord(input, ['reference', 'start']);
      const refBytes = encode(reference);
      if (!['original', 'generated'].includes(reference.kind))
        throw Error('UnsupportedNoteDeleteOwner');
      if (!uint(start, 0xffffffff)) throw Error('InvalidHwp5NoteDeleteTarget');
      return applyNativeEdit(
        memory,
        refBytes,
        (ptr, size) => wasm.hwp5_edit_delete_note(ptr, size, start),
        'InvalidHwp5NoteDeleteResult',
      );
    },
    insertNote(input) {
      ready();
      if (!supportsNoteCreationAbi()) throw Error('NoteCreationUnavailable');
      const { reference, start, kind, ...options } = inlineInsertRecord(input, [
        'reference',
        'start',
        'kind',
        'body',
        'resources',
      ]);
      const refBytes = encode(reference);
      if (!['original', 'generated'].includes(reference.kind))
        throw Error('UnsupportedNoteInsertOwner');
      if (!uint(start, 0xffffffff) || !['footnote', 'endnote'].includes(kind))
        throw Error('InvalidHwp5NoteInsertTarget');
      const values = checkedHwp5NoteInsertOptions(options);
      const bytes = encoder.encode(JSON.stringify({ start, kind, ...values }));
      if (bytes.length > 2 * 1024 * 1024) throw Error('LimitExceeded');
      let outcome;
      try {
        return memory.withBytes(refBytes, (refPtr, refSize) => {
          outcome = applyNativeEdit(
            memory,
            bytes,
            (ptr, size) => wasm.hwp5_edit_insert_note(refPtr, refSize, ptr, size),
            'InvalidHwp5NoteInsertResult',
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
