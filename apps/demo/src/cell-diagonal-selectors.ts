// @ts-ignore Existing wire widths are the sole selector vocabulary.
import { CELL_BORDER_WIDTHS } from '../../../js/cell-border-command.mjs';

export function createCellDiagonalSelectors(
  parent: HTMLElement,
  role: string,
  select: (
    parent: HTMLElement,
    role: string,
    label: string,
    options: readonly (readonly [string, string])[],
  ) => HTMLSelectElement,
) {
  const directions = select(parent, role + '-directions', '방향', [
    ['', '직접 선택하세요'],
    ['none', '대각선 없음'],
    ['rising', '오른쪽 위로 (/)'],
    ['falling', '오른쪽 아래로 (\\)'],
    ['cross', '교차 (X)'],
  ]);
  const style = select(parent, role + '-style', '종류', [
    ['', '직접 선택하세요'],
    ['NONE', '선 없음'],
    ['SOLID', '실선'],
    ['DOUBLE_SLIM', '가는 두 줄 (지원하지 않음)'],
  ]);
  style.children[3].setAttribute('disabled', '');
  (style.children[3] as HTMLOptionElement).disabled = true;
  const width = select(parent, role + '-width', '굵기 (mm)', [
    ['', '직접 선택하세요'],
    ...CELL_BORDER_WIDTHS.map(
      (value: number) => [String(value), (value / 100).toFixed(2)] as const,
    ),
  ]);
  return { directions, style, width };
}
