import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

export function createChartObjectDeleteApi(options: {
  format: 'hwp5' | 'hwpx';
  wasm: unknown;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  check(): void;
}): {
  supportsChartDeletionAbi(): boolean;
  supportsHwp5CellChartDeletionAbi(): boolean;
  deleteChartObject(section: number, objectNode: number): NativeEditOutcome;
};

export function createHwp5TableDeleteApi(
  options: Omit<Parameters<typeof createChartObjectDeleteApi>[0], 'format'>,
): {
  supportsHwp5TableDeletionAbi(): boolean;
  deleteHwp5Table(section: number, tableNode: number): NativeEditOutcome;
};

export function createHwpxTableDeleteApi(
  options: Omit<Parameters<typeof createChartObjectDeleteApi>[0], 'format'>,
): {
  supportsHwpxTableDeletionAbi(): boolean;
  deleteHwpxTable(section: number, tableNode: number): NativeEditOutcome;
};

export function createGeneratedTableDeleteApi(
  options: Parameters<typeof createChartObjectDeleteApi>[0],
): {
  supportsCreatedTableDeletionAbi(): boolean;
  deleteCreatedTable(section: number, identity: string): NativeEditOutcome;
};
