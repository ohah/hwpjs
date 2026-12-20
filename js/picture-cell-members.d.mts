export function pictureCellMembers(
  content: unknown,
  cell: unknown,
  host: unknown,
): readonly unknown[] | null;
export function hwp5CellPictureRun(
  content: unknown,
  host: unknown,
): { readonly units: ReadonlyMap<unknown, number>; readonly width: number } | null;
export const hwpxCellPictureRun: typeof hwp5CellPictureRun;
