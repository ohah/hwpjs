import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

interface ChartTitleCapture {
  readonly section: number;
  readonly wrapper: number;
  readonly title: string;
  readonly maxBytes: number;
}

export function createHwpxChartTitleEditApi(input: {
  wasm: Record<string, unknown>;
  memory: NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
  ready(): void;
  uint(value: number): number;
  encodedText(value: string): Uint8Array;
}): {
  supportsHwpxChartTitleEdit(): boolean;
  captureHwpxChartTitle(section: number, wrapper: number): ChartTitleCapture;
  editHwpxChartTitle(
    capture: ChartTitleCapture,
    input: Readonly<{ expected: string; value: string }>,
  ): NativeEditOutcome;
};
