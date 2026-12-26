import type { ObjectEdit } from '../../packages/core/src/commands/object-edits.ts';

export interface ObjectLook {
  readonly section: number;
  readonly node: number;
  /** An object inside the group `node`. Its place is measured from the corner of the group. */
  readonly inside?: number;
  readonly kind: 'picture' | 'drawing' | 'line' | 'group';
  /** HWPUNIT, before the object turns. */
  readonly width: number;
  readonly height: number;
  readonly horizontalOffset: number;
  readonly verticalOffset: number;
  readonly sizable: boolean;
  readonly inLine: boolean;
  readonly placed: boolean;
  /** 0 beside the text, 1 above and below it, 2 behind it, 3 in front of it. */
  readonly wrap: number | null;
  /** The values of `wrap` that the page can show for this object. */
  readonly wraps: readonly number[];
  /** Left, right, top and bottom. */
  readonly margins: readonly number[] | null;
  readonly fixedSize: boolean;
  readonly fixable: boolean;
  /** Null when the format has no place for it. */
  readonly locked: boolean | null;
  /** Counted with nothing (0), the pictures (1), the tables (2) or the formulas (3). */
  readonly numbers: number | null;
  /** On the left (0), on the right (1), above (2) or below (3). */
  readonly caption: Readonly<{ side: number; gap: number; width: number; whole: boolean }> | null;
  readonly line: Readonly<{ style: number; width: number; color: string }> | null;
  /** In the words of `fill-words.mjs`: a color, 'none', a pattern, a gradient, or 'other'. */
  readonly fill: string | null;
  readonly picture: Readonly<{ brightness: number; contrast: number; effect: number }> | null;
  readonly shadow: Readonly<{ kind: number; color: string; x: number; y: number }> | null | false;
}
export interface ChosenLook {
  width?: number;
  height?: number;
  horizontalOffset?: number;
  verticalOffset?: number;
  inLine?: boolean;
  wrap?: number;
  margins?: (number | undefined)[];
  fixedSize?: boolean;
  locked?: boolean;
  numbers?: number;
  caption?: { side?: number; gap?: number; width?: number; whole?: boolean };
  line?: { style?: number; width?: number; color?: string };
  fill?: string;
  picture?: { brightness?: number; contrast?: number; effect?: number };
  shadow?: { kind?: number; color?: string; x?: number; y?: number };
}
export function objectLook(content: unknown, target: unknown): ObjectLook | null;
export function memberLook(
  content: unknown,
  group: Readonly<{ section: number; drawingNode: number }>,
  node: number,
): ObjectLook | null;
export function lookEdits(look: ObjectLook, chosen: ChosenLook): ObjectEdit[];
