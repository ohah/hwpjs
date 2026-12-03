import type {
  HwpxDrawingOutlineColorCapture,
  HwpxDrawingOutlineColorChange,
  HwpxDrawingOutlineColorTarget,
} from '../packages/core/src/commands/hwpx-drawing-outline-color.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type NativeCapture = Readonly<{
  schemaVersion: 1;
  lease: string;
  section: number;
  drawingNode: number;
  historyRevision: number;
  colorRgb: number;
}>;
export function checkedHwpxDrawingOutlineColorCapture(input: unknown): NativeCapture;
export function checkedHwpxDrawingOutlineColorChange(
  input: unknown,
  capture: Pick<HwpxDrawingOutlineColorCapture, 'colorRgb'>,
): HwpxDrawingOutlineColorChange;
export function createHwpxDrawingOutlineColorApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxDrawingOutlineColorVersion(): 0 | 1;
  captureHwpxDrawingOutlineColor(target: HwpxDrawingOutlineColorTarget): NativeCapture;
  applyHwpxDrawingOutlineColor(
    lease: string,
    change: HwpxDrawingOutlineColorChange,
  ): NativeEditOutcome;
  releaseHwpxDrawingOutlineColor(lease: string): boolean;
};
