import type { CellDiagonalDirections } from '@hwpjs/core';
import type { TableCellBorderDraft } from './table-cell-border-port.ts';

export type TableCellFillKind = 'none' | 'solid' | 'hatch' | 'linear';
export const tableCellHatchOptions = [
  ['', '직접 선택하세요'],
  ['HORIZONTAL', '수평선'],
  ['VERTICAL', '수직선'],
  ['BACK_SLASH', '상향 대각선'],
  ['SLASH', '하향 대각선'],
  ['CROSS', '눈금 무늬'],
  ['CROSS_DIAGONAL', '체크 무늬'],
] as const;
export type TableCellHatchStyle = Exclude<(typeof tableCellHatchOptions)[number][0], ''>;

/** Form strings only. The port owns exact RGB/unit validation and Native requests. */
export type TableCellFillDraft = {
  color: string;
  dirty: boolean;
  kind?: TableCellFillKind;
  hatchColor?: string;
  hatchStyle?: TableCellHatchStyle;
  endColor?: string;
  angle?: string;
  centerX?: string;
  centerY?: string;
  step?: string;
  stepCenter?: string;
};
export type TableCellAppearanceTargetDraft = {
  mode: 'cell' | 'range' | 'table';
  region?: 'outer' | 'inner' | 'all';
  startRow: string;
  endRow: string;
  startColumn: string;
  endColumn: string;
};
export type TableCellDiagonalDirections = '' | CellDiagonalDirections;
export type TableCellDiagonalDraft = {
  dirty: { directions: boolean; style: boolean; width: boolean; color: boolean };
  directions: TableCellDiagonalDirections;
  style: string;
  width: string;
  color: string;
};
export type TableCellAppearanceDraft = {
  diagonal?: TableCellDiagonalDraft;
  border:
    | (TableCellBorderDraft &
        TableCellAppearanceTargetDraft & {
          region: 'outer' | 'inner' | 'all';
        })
    | null;
  background: TableCellFillDraft | null;
  target?: TableCellAppearanceTargetDraft;
};
