import type { NativeEditMemory, NativeEditOutcome } from './native-edit-outcome.mjs';
import type {
  ParagraphMoveDirection,
  ParagraphMoveRequest,
} from '../packages/core/src/commands/paragraph-move-dto.ts';

export const PARAGRAPH_MOVE_DIRECTIONS: readonly ParagraphMoveDirection[];
export type ParagraphMoveOutcome = NativeEditOutcome & { readonly movedParagraph?: number };
export function checkedMovedParagraph(input: unknown): number;
type OutputMemory = NativeEditMemory & { copy(pointer: number, length: number): Uint8Array };
export interface ParagraphMoveApi {
  supportsParagraphMoveAbi(): boolean;
  moveParagraphs(input: ParagraphMoveRequest): ParagraphMoveOutcome;
}
export function createHwpxParagraphMoveApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: OutputMemory;
  check(): void;
}): ParagraphMoveApi;
export function createHwp5ParagraphMoveApi(input: {
  wasm: Readonly<Record<string, unknown>>;
  memory: OutputMemory;
  check(): void;
  ready(): void;
  available(): boolean;
  encode(reference: unknown): Uint8Array;
}): ParagraphMoveApi;
