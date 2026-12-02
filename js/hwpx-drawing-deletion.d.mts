import type { HwpxDrawingDeletionTarget } from '../packages/core/src/commands/hwpx-drawing-deletion.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type Lease = Readonly<{ schemaVersion: 1; leaseKey: string }>;
export function checkedHwpxDrawingDeletionTarget(input: unknown): HwpxDrawingDeletionTarget;
export function createHwpxDrawingDeletionApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxDrawingDeletionVersion(): 0 | 1;
  captureHwpxDrawingDeletion(target: HwpxDrawingDeletionTarget): Lease;
  deleteHwpxDrawing(leaseKey: string): NativeEditOutcome;
  releaseHwpxDrawingDeletion(leaseKey: string): boolean;
};

export function createHwp5DrawingDeletionApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwp5DrawingDeletionVersion(): 0 | 1;
  captureHwp5DrawingDeletion(target: HwpxDrawingDeletionTarget): Lease;
  deleteHwp5Drawing(leaseKey: string): NativeEditOutcome;
  releaseHwp5DrawingDeletion(leaseKey: string): boolean;
};
