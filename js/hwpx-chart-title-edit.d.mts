import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';

type ChartTitleCapture = Readonly<{
  section: number;
  wrapper: number;
  maxBytes: number;
}> &
  (
    | Readonly<{ title: string; titleCanChangePresence?: true }>
    | Readonly<{ title: null; titleCanChangePresence: true }>
  );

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
    input: Readonly<{ expected: string | null; value: string | null }>,
  ): NativeEditOutcome;
};
