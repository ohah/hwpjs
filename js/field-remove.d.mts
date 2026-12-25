import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
import type {
  FieldPlace,
  FieldRemoveRequest,
  RemovableFieldKind,
} from '../packages/core/src/commands/field-remove-dto.ts';

export const FIELD_REMOVE_KINDS: readonly RemovableFieldKind[];
export type FieldRemoveOutcome = NativeEditOutcome & { readonly fieldPlace?: FieldPlace };
export function checkedFieldPlace(input: unknown): FieldPlace;
type OutputMemory = NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
export interface FieldRemoveApi {
  supportsFieldRemovalAbi(): boolean;
  removeField(input: FieldRemoveRequest): FieldRemoveOutcome;
}
export function createHwpxFieldRemoveApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: OutputMemory;
  check(): void;
}): FieldRemoveApi;
export function createHwp5FieldRemoveApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: OutputMemory;
  check(): void;
  ready(): void;
  available(): boolean;
  encode(reference: unknown): Uint8Array;
}): FieldRemoveApi;
