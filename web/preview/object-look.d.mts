import type { ObjectEdit } from '../../packages/core/src/commands/object-edits.ts';

export interface ObjectLook {
  readonly section: number;
  readonly node: number;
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
  readonly wrap: number;
  /** The values of `wrap` that the page can show for this object. */
  readonly wraps: readonly number[];
  /** Left, right, top and bottom. */
  readonly margins: readonly number[];
  readonly fixedSize: boolean;
  readonly fixable: boolean;
  readonly line: Readonly<{ style: number; width: number; color: string }> | null;
  /** A color, 'none', or 'other' for patterns and pictures. */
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
  line?: { style?: number; width?: number; color?: string };
  fill?: string;
  picture?: { brightness?: number; contrast?: number; effect?: number };
  shadow?: { kind?: number; color?: string; x?: number; y?: number };
}
export function objectLook(content: unknown, target: unknown): ObjectLook | null;
export function lookEdits(look: ObjectLook, chosen: ChosenLook): ObjectEdit[];
