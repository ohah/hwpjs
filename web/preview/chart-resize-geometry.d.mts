interface ChartResizeBasis {
  readonly pageClip?: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  };
  readonly width: number;
  readonly height: number;
  readonly origin: readonly [number, number];
  readonly x: readonly [number, number];
  readonly y: readonly [number, number];
}
interface ChartResizeHandle {
  readonly point: readonly [number, number];
  readonly horizontal: boolean;
  readonly vertical: boolean;
  readonly xSide: -1 | 0 | 1;
  readonly ySide: -1 | 0 | 1;
}
interface ChartSizePatch {
  readonly width?: number;
  readonly height?: number;
}
export function chartResizeBasis(
  rectangle: unknown,
  frame: { readonly width: number; readonly height: number },
): ChartResizeBasis | null;
export function chartResizeHit(
  basis: ChartResizeBasis,
  point: readonly number[],
): ChartResizeHandle | null;
export function resizeCursor(
  basis: ChartResizeBasis,
  handle: Pick<ChartResizeHandle, 'xSide' | 'ySide'>,
): string;
export function chartResizePatch(
  basis: ChartResizeBasis,
  handle: ChartResizeHandle,
  point: readonly number[],
): ChartSizePatch | null;

interface ChartOffsets {
  readonly horizontalOffset: number;
  readonly verticalOffset: number;
}
interface ChartMoveBasis extends ChartResizeBasis, ChartOffsets {
  readonly verticalReference: number;
  readonly horizontalReference: number;
  readonly verticalAlignment: number;
  readonly horizontalAlignment: number;
}
export function chartMoveBasis(
  rectangle: unknown,
  frame: ChartOffsets & {
    readonly width: number;
    readonly height: number;
    readonly treatAsCharacter: boolean;
  },
): ChartMoveBasis | null;
export function chartMoveHit(basis: ChartMoveBasis, point: readonly number[]): boolean;
export function chartMovePatch(
  basis: ChartMoveBasis,
  start: readonly number[],
  end: readonly number[],
): Partial<ChartOffsets> | null;
