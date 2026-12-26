import type { ObjectEdit } from '../../packages/core/src/commands/object-edits.ts';

/** Pixels of the document. */
export type PagePoint = readonly [number, number];
type Box = Readonly<{ x: number; y: number; width: number; height: number }>;
export interface ObjectPoints {
  readonly section: number;
  readonly node: number;
  readonly curved: boolean;
  readonly closed: boolean;
  readonly points: readonly PagePoint[];
  readonly modes: readonly number[];
  /** Where the painted box begins, in HWPUNIT from the upper left corner of the object. */
  readonly lead: readonly number[];
}
export function pointsOf(content: unknown, target: unknown): ObjectPoints | null;
export function pagePoints(own: ObjectPoints, box: Box): PagePoint[];
export function nearestEdge(points: readonly PagePoint[], at: PagePoint): number;
export function boxedPoints(
  points: readonly PagePoint[],
): (Box & { readonly points: [number, number][] }) | null;
export function editedPoints(
  own: ObjectPoints,
  box: Box,
  points: readonly PagePoint[],
  modes?: readonly number[],
): ObjectEdit | null;
