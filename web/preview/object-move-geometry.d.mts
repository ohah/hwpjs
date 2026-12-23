import type { chartMoveBasis, chartResizeBasis } from './chart-resize-geometry.mjs';

export type ObjectMovePlacement = Omit<
  NonNullable<ReturnType<typeof chartMoveBasis>>,
  keyof NonNullable<ReturnType<typeof chartResizeBasis>>
>;
export function objectMovePlacement(content: unknown, target: unknown): ObjectMovePlacement | null;
export function objectMoveBasis(
  rectangle: unknown,
  frame: Parameters<typeof chartMoveBasis>[1],
  placement: ObjectMovePlacement | null,
): ReturnType<typeof chartMoveBasis>;
export function objectResizeBasis(
  rectangle: unknown,
  frame: { readonly width: number; readonly height: number },
): ReturnType<typeof chartResizeBasis>;
