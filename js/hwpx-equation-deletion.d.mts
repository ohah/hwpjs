import type { HwpxEquationDeletionTarget } from '../packages/core/src/commands/hwpx-equation-deletion.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type Lease = Readonly<{ schemaVersion: 1; leaseKey: string }>;
export function checkedHwpxEquationDeletionTarget(input: unknown): HwpxEquationDeletionTarget;
export function createHwpxEquationDeletionApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxEquationDeletionVersion(): 0 | 1;
  captureHwpxEquationDeletion(target: HwpxEquationDeletionTarget): Lease;
  deleteHwpxEquation(leaseKey: string): NativeEditOutcome;
  releaseHwpxEquationDeletion(leaseKey: string): boolean;
};

export function createHwp5EquationDeletionApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwp5EquationDeletionVersion(): 0 | 1;
  captureHwp5EquationDeletion(target: HwpxEquationDeletionTarget): Lease;
  deleteHwp5Equation(leaseKey: string): NativeEditOutcome;
  releaseHwp5EquationDeletion(leaseKey: string): boolean;
};
