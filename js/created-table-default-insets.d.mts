import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

import type {
  CreatedTableDefaultInsetsPatch,
  CreatedTableDefaultInsetsTable as CreatedTableDefaultInsetsSelector,
  CreatedTableDefaultInsetsValue,
} from '../packages/core/src/commands/created-table-default-insets-dto.ts';

export type {
  CreatedTableDefaultInsetsPatch,
  CreatedTableDefaultInsetsSelector,
  CreatedTableDefaultInsetsValue,
};
export interface CreatedTableDefaultInsetsObservation
  extends CreatedTableDefaultInsetsSelector, CreatedTableDefaultInsetsValue {
  readonly schemaVersion: 1;
  readonly format: 'hwp5' | 'hwpx';
  readonly lease: string;
  readonly scope?: string;
  readonly historyRevision: number;
}
export interface CreatedTableDefaultInsetsRequest {
  readonly before: CreatedTableDefaultInsetsObservation;
  readonly patch: CreatedTableDefaultInsetsPatch;
}
export function checkedCreatedTableDefaultInsetsSelector(
  input: unknown,
): Readonly<CreatedTableDefaultInsetsSelector>;
export function checkedCreatedTableDefaultInsetsPatch(
  input: unknown,
): CreatedTableDefaultInsetsPatch;
export function checkedCreatedTableDefaultInsetsObservation(
  input: unknown,
): Readonly<CreatedTableDefaultInsetsObservation>;
export function checkedCreatedTableDefaultInsetsRequest(
  input: unknown,
): Readonly<CreatedTableDefaultInsetsRequest>;
export function createCreatedTableDefaultInsetsApi(input: {
  wasm: Record<string, unknown>;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
  prefix: 'hwp5_edit' | 'hwpx_edit';
}): {
  supportsCreatedTableDefaultInsets(): boolean;
  createdTableDefaultInsets(
    selector: CreatedTableDefaultInsetsSelector,
  ): CreatedTableDefaultInsetsObservation;
  setCreatedTableDefaultInsets(request: CreatedTableDefaultInsetsRequest): NativeEditOutcome;
};
