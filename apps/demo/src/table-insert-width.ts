import type { EditorState, SelectionTarget } from '@hwpjs/core';
// @ts-ignore Shared display rule for the insets that a cell takes from its table.
import { sourceTableCellInsetUnits } from '../../../web/preview/table-source-insets.mjs';

const positive = (value: unknown): value is number =>
  Number.isSafeInteger(value) && Number(value) > 0;

/**
 * The width between the margins of the cell, text box, header or footer that holds the caret, in
 * HWPUNIT. A table of that width fills the place it goes into. Null in the body.
 */
export function tableInsertWidth(
  state: EditorState,
  target: SelectionTarget | null,
): number | null {
  const content = state.content as Record<string, any[] | undefined> | undefined;
  const [, kind, node, list] =
    /^section:\d+:(table|drawing|header|footer):(\d+):(?:text:)?list:(\d+)$/.exec(
      target?.owner ?? '',
    ) ?? [];
  if (!content || !target || !kind) return null;
  const own = (rows: any[] | undefined, key: string, value: string | undefined) =>
    rows?.find((row) => row.section === target.section && row[key] === Number(value));
  let width: unknown,
    sides: unknown = [0, 0];
  if (kind === 'table') {
    const table = own(content.tables, 'tableNode', node);
    const cell = table?.cells.find((item: any) => item.listNode === Number(list));
    width = cell?.width;
    sides = sourceTableCellInsetUnits(table, cell);
  } else if (kind === 'drawing') {
    const { geometry, text } = own(content.drawings, 'drawingNode', node)?.source ?? {};
    width = geometry?.width;
    sides = text?.margins;
  } else {
    width =
      own(content.pageAreaSources, 'list_node', list)?.width ??
      own(content.paragraphFlows, 'paragraph', String(target.paragraph))?.page_area?.width;
  }
  if (!positive(width) || !Array.isArray(sides)) return null;
  const room = width - Number(sides[0]) - Number(sides[1]);
  return positive(room) ? room : null;
}
