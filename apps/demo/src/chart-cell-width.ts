import type { InlineObjectOwnedAddress } from '../../../packages/core/src/commands/inline-object-placement-dto.ts';
// @ts-ignore The same physical margin selection is used for cell layout.
import { sourceTableCellInsetUnits } from '../../../web/preview/table-source-insets.mjs';

interface Cell {
  width: number;
  createdCellInsets?: { effective: readonly number[] };
  row: number;
  column: number;
  listNode: number;
}
interface Table {
  section: number;
  identity?: string;
  tableNode?: number;
  cells: readonly Cell[];
}

// A draft size only. The current caret and target are rechecked at submit.
export function chartCellWidth(content: unknown, address?: InlineObjectOwnedAddress) {
  if (!address || address.owner.kind === 'body') return;
  const { owner, section } = address;
  const data = content as {
    format?: string;
    createdTables?: readonly Table[];
    tables?: readonly Table[];
  };
  if (data?.format !== 'hwpx') return;
  const tables = (owner.kind === 'createdCell' ? data.createdTables : data.tables)?.filter(
    (t) =>
      t.section === section &&
      (owner.kind === 'createdCell'
        ? t.identity === owner.identity
        : t.tableNode === owner.table_node),
  );
  if (tables?.length !== 1) return;
  const cells = tables[0].cells.filter((c) =>
    owner.kind === 'createdCell'
      ? c.row === owner.row && c.column === owner.column
      : c.listNode === owner.list_node,
  );
  if (cells.length !== 1) return;
  const [cell] = cells;
  const insets: readonly number[] | undefined =
    owner.kind === 'createdCell'
      ? cell.createdCellInsets?.effective
      : sourceTableCellInsetUnits(tables[0], cell);
  if (
    !insets ||
    insets.length !== 4 ||
    !insets.every((n) => Number.isSafeInteger(n) && n >= 0) ||
    !Number.isSafeInteger(cell.width) ||
    cell.width > 0xffffffff
  )
    return;
  const width = cell.width - insets[0] - insets[1];
  return width > 0 ? width : undefined;
}
