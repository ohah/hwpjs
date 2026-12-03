import type {
  HwpxTableCaptionSide,
  HwpxTableCaptionSideTarget,
  HwpxTableCaptionSideChange,
} from '../packages/core/src/commands/hwpx-table-caption-side.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type NativeCapture = Readonly<{
  schemaVersion: 1;
  lease: string;
  section: number;
  tableNode: number;
  captionNode: number;
  historyRevision: number;
  side: HwpxTableCaptionSide;
}>;
export function checkedHwpxTableCaptionSideTarget(input: unknown): HwpxTableCaptionSideTarget;
export function checkedHwpxTableCaptionSideCapture(input: unknown): NativeCapture;
export function checkedHwpxTableCaptionSideChange(
  input: unknown,
  capture: { side: HwpxTableCaptionSide },
): HwpxTableCaptionSideChange;
export function createHwpxTableCaptionSideApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxTableCaptionSideVersion(): 0 | 1;
  captureHwpxTableCaptionSide(target: HwpxTableCaptionSideTarget): NativeCapture;
  applyHwpxTableCaptionSide(lease: string, change: HwpxTableCaptionSideChange): NativeEditOutcome;
  releaseHwpxTableCaptionSide(lease: string): boolean;
};

export function createHwp5TableCaptionSideApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwp5TableCaptionSideVersion(): 0 | 1;
  captureHwp5TableCaptionSide(target: HwpxTableCaptionSideTarget): NativeCapture;
  applyHwp5TableCaptionSide(lease: string, change: HwpxTableCaptionSideChange): NativeEditOutcome;
  releaseHwp5TableCaptionSide(lease: string): boolean;
};
