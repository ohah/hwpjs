export function hwp5ChartCellBox(
  content: unknown,
  target: unknown,
): Readonly<{ width: number; height: number }> | null;
export function hwp5PendingChartBox(
  content: unknown,
  caret: unknown,
): Readonly<{ width: number; height: number }> | null;
export function hwp5CellChartOwner(
  content: unknown,
  row: unknown,
  target: unknown,
  flow?: unknown,
): boolean;
