import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

export function createChartObjectDeleteApi(options: {
  format: 'hwp5' | 'hwpx';
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  supportsChartDeletionAbi(): boolean;
  deleteChartObject(section: number, objectNode: number): NativeEditOutcome;
};
