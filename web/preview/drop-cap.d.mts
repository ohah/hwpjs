import type { ObjectEdit } from '../../packages/core/src/commands/object-edits.ts';

export type DropCapStyle = 'double' | 'triple' | 'margin';
type Place = Readonly<{ section: number; paragraph: number }>;
export interface DropCapLook {
  readonly style: DropCapStyle;
  /** The color of the line around the letter, or null for none. */
  readonly line: string | null;
  readonly fill: string | null;
  /** HWPUNIT between the letter and the text. */
  readonly gap: number;
}
export const DROP_CAPS: Readonly<Record<DropCapStyle, number>>;
export function dropCapAt(
  content: unknown,
  place: Place,
): (DropCapLook & Readonly<{ letter: string; unit: number; node: number }>) | null;
export function dropCapSource(
  content: unknown,
  place: Place,
): (Partial<DropCapLook> & Readonly<{ letter: string; unit: number; made: boolean }>) | null;
export function dropCapEdits(
  content: unknown,
  place: Place,
  look: DropCapLook & Readonly<{ wide?: number }>,
): Readonly<{ letter: string; unit: number; size: number; edits: ObjectEdit[] }> | null;
export function dropCapText(
  content: unknown,
  place: Place,
  own: Readonly<{ letter: string; unit: number; style: DropCapStyle; gap: number }>,
): Readonly<{ paragraph: number; edits: ObjectEdit[] }> | null;
export function dropCapRemoval(content: unknown, place: Place): ObjectEdit | null;
