export const CELL_BORDER_STYLES: readonly string[];
export const CELL_BORDER_WIDTHS: readonly number[];
export type CellBorderInput = {
  section: number;
  tableNode: number;
  listNode: number;
  edges: number;
  style: string;
  width: number;
  color: number;
};
export function cellBorderStyleCode(style: unknown): number;
export function validateCellBorder(input: unknown): Readonly<CellBorderInput>;
export function validateCellBorderMessage(input: unknown): Readonly<CellBorderInput>;
