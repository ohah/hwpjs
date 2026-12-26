import type { ObjectGeometryPatch } from '../../packages/core/src/commands/object-geometry-dto.ts';
import type { ObjectEdit } from '../../packages/core/src/commands/object-edits.ts';
import type { chartResizeBasis } from './chart-resize-geometry.mjs';

export interface RewrittenFrame {
  readonly section: number;
  readonly node: number;
  /** Clockwise, in degrees. */
  readonly angle: number;
  readonly frame: Readonly<{
    width: number;
    height: number;
    horizontalOffset: number;
    verticalOffset: number;
    treatAsCharacter: boolean;
  }>;
  readonly editable: Readonly<{ size: boolean; position: boolean }>;
}
type Place = Pick<RewrittenFrame, 'section' | 'node' | 'frame'>;
export function rewrittenFrame(content: unknown, target: unknown): RewrittenFrame | null;
export function turnedBasis(
  rectangle: unknown,
  own: Pick<RewrittenFrame, 'frame' | 'angle'>,
): ReturnType<typeof chartResizeBasis>;
export function placeEdit(own: Place, patch: ObjectGeometryPatch): ObjectEdit;
export function resizeEdit(
  own: Place,
  patch: ObjectGeometryPatch,
  handle?: Readonly<{ xSide?: number; ySide?: number }>,
): ObjectEdit;
