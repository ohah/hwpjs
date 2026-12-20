export function pictureCellMembers(
  content: unknown,
  cell: unknown,
  host: unknown,
): readonly { readonly text: string }[] | null;
export function hwp5CellPictureRun(
  content: unknown,
  host: unknown,
): { readonly units: ReadonlyMap<unknown, number>; readonly width: number } | null;
export function hwpxCellPictureRun(
  content: unknown,
  host: unknown,
  members?: readonly unknown[],
): {
  readonly units: ReadonlyMap<unknown, number>;
  readonly width: number;
  readonly siblingHeight: number;
} | null;
