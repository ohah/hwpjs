import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

import type {
  OriginalTableDefaultInsetsPatch,
  OriginalTableDefaultInsetsSelector,
  OriginalTableDefaultInsetsValue,
} from '../packages/core/src/commands/original-table-default-insets-dto.ts';
export type { OriginalTableDefaultInsetsPatch, OriginalTableDefaultInsetsSelector };

export interface OriginalTableDefaultInsetsObservation
  extends OriginalTableDefaultInsetsSelector, OriginalTableDefaultInsetsValue {
  readonly schemaVersion: 1;
  readonly format: 'hwp5' | 'hwpx';
  readonly lease: string | null;
  readonly scope?: string;
  readonly historyRevision: number;
}
export interface OriginalTableDefaultInsetsRequest {
  readonly before: OriginalTableDefaultInsetsObservation;
  readonly patch: OriginalTableDefaultInsetsPatch;
}
export function checkedOriginalTableDefaultInsetsSelector(
  input: unknown,
): Readonly<OriginalTableDefaultInsetsSelector>;
export function checkedOriginalTableDefaultInsetsPatch(
  input: unknown,
): OriginalTableDefaultInsetsPatch;
export function checkedOriginalTableDefaultInsetsObservation(
  input: unknown,
): Readonly<OriginalTableDefaultInsetsObservation>;
export function checkedOriginalTableDefaultInsetsRequest(
  input: unknown,
): Readonly<OriginalTableDefaultInsetsRequest>;
export function createOriginalTableDefaultInsetsApi(input: {
  wasm: Record<string, unknown>;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
  prefix: 'hwp5_edit' | 'hwpx_edit';
}): {
  supportsOriginalTableDefaultInsets(): boolean;
  originalTableDefaultInsets(
    selector: OriginalTableDefaultInsetsSelector,
  ): OriginalTableDefaultInsetsObservation;
  setOriginalTableDefaultInsets(request: OriginalTableDefaultInsetsRequest): NativeEditOutcome;
};
