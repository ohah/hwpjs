export function hwp5EquationCellBox(
  content: unknown,
  target: unknown,
): Readonly<{ width: number; height: number }> | null;
export function hwp5CellEquationOwner(
  content: unknown,
  row: unknown,
  node: number,
  unit: number,
  flow?: unknown,
): boolean;
export function hwp5PendingEquationBox(
  content: unknown,
  caret: unknown,
): Readonly<{ width: number; height: number }> | null;
