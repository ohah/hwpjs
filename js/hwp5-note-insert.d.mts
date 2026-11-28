import type { Hwp5NoteInsertOptions } from '../packages/core/src/commands/note-insert-dto.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

export function checkedHwp5NoteInsertOptions(input: unknown): Hwp5NoteInsertOptions;
export function createHwp5NoteInsertApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: NativeEditMemory;
  check(): void;
  ready(): void;
  available(): boolean;
  encode(reference: unknown): Uint8Array;
}): {
  supportsNoteCreationAbi(): boolean;
  supportsNoteDeletionAbi(): boolean;
  supportsIndependentNoteSections(): boolean;
  deleteNote(input: unknown): NativeEditOutcome;
  insertNote(input: unknown): NativeEditOutcome;
};
