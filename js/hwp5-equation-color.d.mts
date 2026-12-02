import type {
  Hwp5EquationColorCapture,
  Hwp5EquationColorChange,
  Hwp5EquationColorTarget,
} from '../packages/core/src/commands/hwp5-equation-color.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type NativeCapture = Readonly<{
  schemaVersion: 1;
  lease: string;
  section: number;
  equationNode: number;
  layout: 'version-only';
  historyRevision: number;
  colorRgb: number;
}>;
export function checkedHwp5EquationColorCapture(input: unknown): NativeCapture;
export function checkedHwp5EquationColorChange(
  input: unknown,
  capture: Pick<Hwp5EquationColorCapture, 'colorRgb'>,
): Hwp5EquationColorChange;
export function createHwp5EquationColorApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwp5EquationColorVersion(): 0 | 1;
  captureHwp5EquationColor(target: Hwp5EquationColorTarget): NativeCapture;
  applyHwp5EquationColor(lease: string, change: Hwp5EquationColorChange): NativeEditOutcome;
  releaseHwp5EquationColor(lease: string): boolean;
};
