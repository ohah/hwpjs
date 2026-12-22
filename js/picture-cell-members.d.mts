export function trailingCellPictures(text: string): number;
export function pictureCellMembers(
  content: unknown,
  cell: unknown,
  host: unknown,
): readonly { readonly text: string }[] | null;
export const hwp5CellPictureRun: typeof hwpxCellPictureRun;
export function hwpxCellPictureRun(
  content: unknown,
  host: unknown,
  members?: readonly unknown[],
  unit?: number,
): {
  readonly units: ReadonlyMap<unknown, number>;
  readonly width: number;
  readonly siblingHeight: number;
} | null;
