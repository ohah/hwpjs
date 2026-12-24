import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
import type {
  ControlCaret,
  ControlInsertOptions,
  ControlInsertKind,
  CheckedControlInsertOptions,
} from '../packages/core/src/commands/control-insert-dto.ts';

export const CONTROL_INSERT_KINDS: readonly ControlInsertKind[];
export type ControlInsertOutcome = NativeEditOutcome & {
  readonly controlCaret?: ControlCaret | null;
};
export function checkedControlInsertOptions(input: unknown): CheckedControlInsertOptions;
export function checkedControlCaret(input: unknown): ControlCaret | null;
type OutputMemory = NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
export function createHwpxControlInsertApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: OutputMemory;
  check(): void;
}): {
  supportsControlInsertionAbi(): boolean;
  insertControl(input: ControlInsertOptions & { readonly target: unknown }): ControlInsertOutcome;
};
export function createHwp5ControlInsertApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: OutputMemory;
  check(): void;
  ready(): void;
  available(): boolean;
  encode(reference: unknown): Uint8Array;
}): {
  supportsControlInsertionAbi(): boolean;
  insertControl(
    input: ControlInsertOptions & { readonly reference: unknown; readonly start: number },
  ): ControlInsertOutcome;
};
