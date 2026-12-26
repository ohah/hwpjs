import type { CellBorderStyle, CellDiagonalDirections } from '@hwpjs/core';
import { borderLineLabels } from './border-line-labels.ts';
import { createCellDiagonalSelectors } from './cell-diagonal-selectors.ts';
// @ts-ignore Reuse the normalized projection, width and RGB vocabularies.
import { validateCreatedCellAppearance } from '../../../js/created-cell-properties-projection.mjs';
// @ts-ignore Shared direction vocabulary.
import { TABLE_DIAGONAL_DIRECTIONS } from '../../../js/table-diagonal-directions.mjs';
// @ts-ignore Supported width enum.
import { CELL_BORDER_WIDTHS } from '../../../js/cell-border-command.mjs';
// @ts-ignore Shared RGB parser.
import { parseCharacterColor } from '../../../js/character-color-args.mjs';

export type CreatedDiagonalPatch = {
  directions?: CellDiagonalDirections;
  style?: CellBorderStyle;
  width?: number;
  color?: number;
};

export function createdDiagonalObservation(source: unknown): CreatedDiagonalPatch | undefined {
  if (!source || typeof source !== 'object') return undefined;
  const { effectsSupported, value } = source as { effectsSupported?: unknown; value?: unknown };
  if (effectsSupported !== true) return undefined;
  try {
    const { directions, stroke } = validateCreatedCellAppearance(value).diagonal;
    if (!directions || !Object.hasOwn(borderLineLabels, stroke.style)) return undefined;
    return {
      directions,
      style: stroke.style,
      ...(stroke.width_hundredth_mm !== null ? { width: stroke.width_hundredth_mm } : {}),
      ...(stroke.color !== null ? { color: stroke.color } : {}),
    };
  } catch {
    return undefined;
  }
}

export function createCreatedCellDiagonalView(
  doc: Document,
  before: CreatedDiagonalPatch | undefined,
  onChange: () => void,
) {
  const element = doc.createElement('fieldset');
  element.className = 'hwp-table-cell-properties-group';
  const legend = doc.createElement('legend');
  legend.textContent = '셀 대각선';
  element.append(legend);
  if (before) {
    const note = doc.createElement('p');
    note.textContent = '현재 셀의 값을 표시합니다. 바꿀 값만 변경하세요.';
    element.append(note);
  }
  const add = <T extends HTMLInputElement | HTMLSelectElement>(
    node: T,
    role: string,
    caption: string,
  ) => {
    const label = doc.createElement('label');
    label.textContent = caption;
    node.dataset.role = role;
    node.setAttribute('aria-label', caption);
    label.append(node);
    element.append(label);
    for (const event of ['input', 'change']) node.addEventListener(event, onChange);
    return node;
  };
  const { directions, style, width } = createCellDiagonalSelectors(
    element,
    'created-cell-diagonal',
    (_parent, role, caption, choices) => {
      const select = add(doc.createElement('select'), role, caption);
      for (const [value, text] of choices) {
        const option = doc.createElement('option');
        option.value = value;
        option.textContent = text;
        select.append(option);
      }
      return select;
    },
  );
  const color = add(doc.createElement('input'), 'created-cell-diagonal-color', '대각선 RGB');
  color.type = 'text';
  const initial = [
    before?.directions ?? '',
    before?.style ?? '',
    String(before?.width ?? ''),
    before?.color === undefined ? '' : before.color.toString(16).padStart(6, '0'),
  ];
  const controls = [directions, style, width, color];
  controls.forEach((field, i) => {
    field.value = initial[i];
  });
  const values = () => controls.map((field) => field.value);
  const changed = () => values().some((value, i) => value !== initial[i]);
  return {
    element,
    changed,
    patch(): CreatedDiagonalPatch {
      const [d, s, w, c] = values();
      if (d && !TABLE_DIAGONAL_DIRECTIONS.includes(d as CellDiagonalDirections))
        throw Error('대각선 방향을 확인하세요.');
      if (s && !Object.hasOwn(borderLineLabels, s)) throw Error('대각선 선 종류를 확인하세요.');
      if (w && !CELL_BORDER_WIDTHS.includes(Number(w))) throw Error('대각선 굵기를 확인하세요.');
      const parsed = c ? parseCharacterColor('#' + c) : null;
      if (c && parsed === null) throw Error('대각선 색상은 RGB 6자리로 입력하세요.');
      const out: CreatedDiagonalPatch = {
        ...(d && d !== initial[0] ? { directions: d as CreatedDiagonalPatch['directions'] } : {}),
        ...(s && s !== initial[1] ? { style: s as CreatedDiagonalPatch['style'] } : {}),
        ...(w && w !== initial[2] ? { width: Number(w) } : {}),
        ...(parsed !== null && parsed !== before?.color ? { color: parsed } : {}),
      };
      if (!Object.keys(out).length) throw Error('변경한 값이 없습니다.');
      const startsDirection =
        out.directions !== undefined &&
        out.directions !== 'none' &&
        (!before?.directions || before.directions === 'none');
      if (
        out.directions !== 'none' &&
        out.style !== 'NONE' &&
        (!d || !s || !w || parsed === null || (startsDirection && s === 'NONE'))
      )
        throw Error('새 대각선의 방향·종류·굵기·색을 모두 선택하세요.');
      return out;
    },
    setDisabled(disabled: boolean) {
      for (const field of controls) field.disabled = disabled;
    },
  };
}
