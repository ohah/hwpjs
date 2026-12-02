import type {
  HwpxTextboxInnerInsetsCapture,
  HwpxTextboxInnerInsetsChange,
  HwpxTextboxInnerInsetsTarget,
} from '../packages/core/src/commands/hwpx-textbox-inner-insets.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type Geometry = Pick<HwpxTextboxInnerInsetsCapture, 'margins' | 'width' | 'height'>;
type NativeCapture = Readonly<Geometry & { schemaVersion: 1; leaseKey: string }>;
export function checkedHwpxTextboxInnerInsetsCapture(input: unknown): NativeCapture;
export function checkedHwpxTextboxInnerInsetsChange(
  input: unknown,
  capture: Geometry,
): HwpxTextboxInnerInsetsChange;
export function createHwpxTextboxInnerInsetsApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxTextboxInnerInsetsVersion(): 0 | 1;
  captureHwpxTextboxInnerInsets(target: HwpxTextboxInnerInsetsTarget): NativeCapture;
  applyHwpxTextboxInnerInsets(
    leaseKey: string,
    change: HwpxTextboxInnerInsetsChange,
  ): NativeEditOutcome;
  releaseHwpxTextboxInnerInsets(leaseKey: string): boolean;
};
