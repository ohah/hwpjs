import type { HwpxPictureDeletionTarget } from '../packages/core/src/commands/hwpx-picture-deletion.ts';
import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
type Lease = Readonly<{ schemaVersion: 1; leaseKey: string }>;
export function checkedHwpxPictureDeletionTarget(input: unknown): HwpxPictureDeletionTarget;
export function checkedHwpxPictureDeletionLease(input: unknown): Lease;
export function createHwpxPictureDeletionApi(options: {
  wasm: unknown;
  memory: NativeEditMemory & { copy(ptr: number, len: number): Uint8Array };
  check(): void;
}): {
  hwpxPictureDeletionVersion(): 0 | 1;
  captureHwpxPictureDeletion(target: HwpxPictureDeletionTarget): Lease;
  deleteHwpxPicture(leaseKey: string): NativeEditOutcome;
  releaseHwpxPictureDeletion(leaseKey: string): boolean;
};
