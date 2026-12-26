import type { SectionRewriteAction } from '../packages/core/src/commands/object-geometry-dto.ts';
export interface SectionRewrite {
  readonly section: number;
  readonly action: SectionRewriteAction;
  /** The table or the object in the current source. */
  readonly node: number;
  readonly historyRevision: number;
  /** The first row of the second table, or degrees clockwise. */
  readonly value?: number;
  /** The objects of a new group and their places in it, in HWPUNIT. */
  readonly members?: readonly { readonly node: number; readonly x: number; readonly y: number }[];
  /** The size of an object before it turns. */
  readonly width?: number;
  readonly height?: number;
  /** Distances, the side that a new size leaves alone, or the brightness and the contrast. */
  readonly x?: number;
  readonly y?: number;
  /** Of a shadow, as 0xRRGGBB. */
  readonly color?: number;
  /** An object inside the group `node`. */
  readonly inside?: number;
  /** The points of a polygon or a curve, with 1 where a curve goes on to the next one. */
  readonly points?: readonly (readonly number[])[];
}
export const SECTION_REWRITE_VALUES: readonly string[];
export const SECTION_REWRITES: readonly SectionRewriteAction[];
export function checkedSectionRewrite(input: unknown): Readonly<Record<string, unknown>>;
