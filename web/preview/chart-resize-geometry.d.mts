interface ChartResizeBasis {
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
export function chartResizePatch(
  basis: ChartResizeBasis,
  handle: ChartResizeHandle,
  point: readonly number[],
): ChartSizePatch | null;
