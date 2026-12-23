import { tableCellHatchOptions } from './table-cell-fill-draft.ts';
import { tableCellFillValue } from './table-cell-style-values.ts';
import { borderLineOptions } from './border-line-labels.ts';
import {
  createCreatedCellDiagonalView,
  type CreatedDiagonalPatch,
} from './created-cell-diagonal-view.ts';
import type {
  CellInsetsPatch,
  CellInsetsValue,
  OriginalTableDefaultInsetsPatch,
} from '@hwpjs/core';
import {
  createCellInsetsFields,
  createTableDefaultInsetsFields,
} from './table-cell-insets-fields.ts';
import './table-cell-properties.css';
import { createDialogLayer } from './dialog-layer.ts';
import { createCellSizeUnitDraft, type CellSizeUnit } from './table-cell-size-units.ts';
import { tableCellDimensions } from './table-cell-properties-port.ts';
import type { CreatedCellPropertiesPatch } from './created-cell-properties-port.ts';
type LegacyPatch = CreatedCellPropertiesPatch & {
  appearance?: NonNullable<CreatedCellPropertiesPatch['appearance']> & {
    diagonal?: CreatedDiagonalPatch;
  };
};
export type CreatedCellPropertiesUiPatch =
  | LegacyPatch
  | {
      insets: CellInsetsPatch;
    }
  | {
      tableDefaults: OriginalTableDefaultInsetsPatch;
    };

export function createCreatedCellPropertiesView(
  root: HTMLElement,
  expected: { width: number; height: number },
  callbacks: {
    apply(patch: CreatedCellPropertiesUiPatch): void;
    dismiss(): void;
  },
  writeReason: string | null,
  alignment?: { value: 0 | 1 | 2 | null; writable: boolean },
  insets?: { observation: CellInsetsValue; writable: boolean },
  diagonal?: { observation?: CreatedDiagonalPatch },
  tableDefaults?: { margins: CellInsetsValue['effective']; writable: boolean },
) {
  const layer = createDialogLayer(root, {
    role: 'created-cell-properties-dialog',
    title: '표/셀 속성',
    mode: 'modal',
    onDismiss: callbacks.dismiss,
  });
  const doc = root.ownerDocument,
    sizes = createCellSizeUnitDraft(expected);
  const fields: Record<string, HTMLInputElement | HTMLSelectElement> = {};
  const add = (name: string, label: string, choices?: readonly string[]) => {
    const row = doc.createElement('label'),
      text = doc.createElement('span');
    text.textContent = label;
    const input = choices ? doc.createElement('select') : doc.createElement('input');
    if (choices)
      for (const value of choices) {
        const option = doc.createElement('option');
        option.value = value;
        option.textContent = value || '변경하지 않음';
        input.append(option);
      }
    input.dataset.role = `created-cell-${name}`;
    input.setAttribute('aria-label', label);
    row.append(text, input);
    layer.body.append(row);
    fields[name] = input;
    return input;
  };
  const unit = add('unit', '단위', ['mm', 'pt']);
  unit.value = 'mm';
  const width = add('width', '셀 너비'),
    height = add('height', '셀 높이');
  width.value = sizes.read().width;
  height.value = sizes.read().height;
  const vertical = add('vertical-alignment', '세로 정렬', ['', '0', '1', '2']);
  const labels = ['확인할 수 없음', '위쪽', '가운데', '아래쪽'];
  Array.from(vertical.children).forEach((option, index) => {
    option.textContent = labels[index];
    if (index === 0) (option as HTMLOptionElement).disabled = true;
  });
  vertical.value = alignment?.value == null ? '' : String(alignment.value);
  const alignmentAvailable = alignment?.value != null && alignment.writable;
  const fillMode = add('fill-mode', '채우기', ['', 'none', 'solid', 'hatch', 'linear']);
  for (const option of Array.from(fillMode.children)) {
    if ((option as HTMLOptionElement).value === 'none') option.textContent = '채우기 없음';
    if ((option as HTMLOptionElement).value === 'solid') option.textContent = '단색';
    if ((option as HTMLOptionElement).value === 'hatch') option.textContent = '무늬';
    if ((option as HTMLOptionElement).value === 'linear') option.textContent = '선형 그라데이션';
  }
  const fill = add('fill', '배경색 RGB (변경할 때만 6자리 입력)');
  const hatchColor = add('hatch-color', '무늬색 RGB (6자리 입력)');
  const hatchStyle = add(
    'hatch-style',
    '무늬 모양',
    tableCellHatchOptions.map(([value]) => value),
  );
  for (const [index, option] of Array.from(hatchStyle.children).entries())
    option.textContent = tableCellHatchOptions[index][1];
  const endColor = add('gradient-end-color', '그라데이션 끝 색 RGB (6자리 입력)');
  const angle = add('gradient-angle', '그라데이션 각도 (0–359)');
  const step = add('gradient-step', '그라데이션 단계 (2–100)');
  const stepCenter = add('gradient-step-center', '그라데이션 단계 중심 (0–100)');
  const gradientInputs = [endColor, angle, step, stepCenter];

  const style = add('border-style', '바깥 테두리 종류', [
    '',
    ...borderLineOptions.map(([value]) => value),
  ]);
  for (const [index, option] of Array.from(style.children).entries())
    if (index) option.textContent = borderLineOptions[index - 1][1];
  const borderWidth = add('border-width', '바깥 테두리 굵기 (0.01mm)', [
    '',
    '10',
    '12',
    '15',
    '20',
    '25',
    '30',
    '40',
    '50',
    '60',
    '70',
    '100',
    '150',
    '200',
    '300',
    '400',
    '500',
  ]);
  const borderColor = add('border-color', '바깥 테두리 RGB (변경할 때만 6자리 입력)');
  const insetFields = insets ? createCellInsetsFields(doc, insets.observation, refresh) : undefined;
  if (insetFields) layer.body.append(insetFields.element);
  const tableDefaultFields = tableDefaults
    ? createTableDefaultInsetsFields(doc, tableDefaults.margins, refresh)
    : undefined;
  if (tableDefaultFields) layer.body.append(tableDefaultFields.element);
  const diagonalFields = diagonal
    ? createCreatedCellDiagonalView(doc, diagonal.observation, refresh)
    : undefined;
  if (diagonalFields) layer.body.append(diagonalFields.element);
  const note = doc.createElement('p');
  note.textContent =
    '변경은 실행 취소 한 단계로 기록됩니다. HWP 저장 시 조판 갱신 안내를 확인하세요.';
  layer.body.append(note);
  const status = doc.createElement('p'),
    apply = doc.createElement('button'),
    cancel = doc.createElement('button');
  apply.type = cancel.type = 'button';
  apply.textContent = '확인';
  cancel.textContent = '닫기';
  apply.dataset.role = 'created-cell-apply';
  cancel.dataset.role = 'created-cell-cancel';
  layer.body.append(status);
  layer.footer.append(apply, cancel);
  layer.setDefaultButton(apply);
  let busy = false,
    stale = false,
    disposed = false,
    composing = false;
  const rgb = (value: string) => {
    if (!/^[\da-fA-F]{6}$/.test(value)) throw Error('색상은 RGB 6자리로 입력하세요.');
    return Number.parseInt(value, 16);
  };
  const insetChanged = () => insets?.writable === true && insetFields?.changed() === true;
  const tableDefaultChanged = () =>
    tableDefaults?.writable === true && tableDefaultFields?.changed() === true;
  const patch = (): CreatedCellPropertiesUiPatch => {
    const dimensions = tableCellDimensions({ ...sizes.points(), mode: 'cell' }, expected),
      dirty = sizes.points().dirty;
    const size = {
      ...(dirty.width ? { width: dimensions.width } : {}),
      ...(dirty.height ? { height: dimensions.height } : {}),
    };
    const stroke = {
      ...(style.value ? { style: style.value } : {}),
      ...(borderWidth.value ? { width: Number(borderWidth.value) } : {}),
      ...(borderColor.value ? { color: rgb(borderColor.value) } : {}),
    };
    let background;
    switch (fillMode.value) {
      case 'none':
        background = { kind: 'none' };
        break;
      case 'solid':
        background = { kind: 'solid', color: rgb(fill.value) };
        break;
      case 'hatch': {
        const pattern = tableCellHatchOptions.find(([value]) => value === hatchStyle.value)?.[0];
        if (!pattern) throw Error('무늬 모양을 선택하세요.');
        background = tableCellFillValue({
          kind: 'hatch',
          dirty: true,
          color: `#${fill.value}`,
          hatchColor: `#${hatchColor.value}`,
          hatchStyle: pattern,
        });
        break;
      }
      case 'linear': {
        const gradient = tableCellFillValue({
          kind: 'linear',
          dirty: true,
          color: `#${fill.value}`,
          endColor: `#${endColor.value}`,
          angle: angle.value,
          centerX: '0',
          centerY: '0',
          step: step.value,
          stepCenter: stepCenter.value,
        });
        if (gradient.step === undefined || gradient.step < 2)
          throw Error('그라데이션 단계는 2 이상이어야 합니다.');
        background = gradient;
        break;
      }
    }
    const appearance = {
      ...(background ? { fill: background } : {}),
      ...(Object.keys(stroke).length
        ? {
            borders: Object.fromEntries(
              ['left', 'right', 'top', 'bottom'].map((edge) => [edge, stroke]),
            ),
          }
        : {}),
    };
    let verticalAlignment: 0 | 1 | 2 | undefined;
    if (alignmentAvailable) {
      if (!['0', '1', '2'].includes(vertical.value))
        throw Error('지원하지 않는 세로 정렬 값입니다.');
      const current = Number(vertical.value) as 0 | 1 | 2;
      if (current !== alignment.value) verticalAlignment = current;
    }
    const legacyChanged =
      Object.keys(size).length > 0 ||
      Object.keys(appearance).length > 0 ||
      verticalAlignment !== undefined;
    if (tableDefaultChanged() && tableDefaultFields) {
      if (legacyChanged || insetChanged() || diagonalFields?.changed())
        throw Error('표 기본 안쪽 여백은 다른 속성과 따로 적용하세요.');
      try {
        return { tableDefaults: tableDefaultFields.patch() };
      } catch {
        throw Error('표 기본 안쪽 여백은 0 이상 허용 범위로 입력하세요.');
      }
    }
    if (diagonalFields?.changed()) {
      if (legacyChanged || (insets?.writable && insetFields?.changed()))
        throw Error('대각선과 다른 셀 속성은 따로 적용하세요.');
      return { appearance: { diagonal: diagonalFields.patch() } };
    }
    if (insets?.writable && insetFields?.changed()) {
      if (legacyChanged) throw Error('안쪽 여백과 다른 셀 속성은 따로 적용하세요.');
      try {
        return { insets: insetFields.patch() };
      } catch {
        throw Error('안쪽 여백은 0 이상 허용 범위로 입력하고 내용 영역을 남겨주세요.');
      }
    }
    if (!legacyChanged) throw Error('변경한 값이 없습니다.');
    return {
      ...(Object.keys(size).length ? { size } : {}),
      ...(verticalAlignment === undefined ? {} : { verticalAlignment }),
      ...(Object.keys(appearance).length ? { appearance } : {}),
    };
  };
  function refresh() {
    const blocked = disposed || busy || stale || !!writeReason;
    let error =
      insetChanged() || tableDefaultChanged() || diagonalFields?.changed() ? null : writeReason;
    try {
      patch();
    } catch (cause) {
      error ||= cause instanceof Error ? cause.message : String(cause);
    }
    for (const input of Object.values(fields)) input.disabled = blocked;
    insetFields?.setControls(
      disposed || busy || stale || composing || insets?.writable !== true,
      insets?.writable
        ? '현재 생성 셀 하나에 적용합니다. 다른 속성과 따로 적용하세요.'
        : '현재 셀의 안쪽 여백을 변경할 수 없습니다.',
    );
    tableDefaultFields?.setControls(
      disposed || busy || stale || tableDefaults?.writable !== true,
      tableDefaults?.writable
        ? '이 표에서 기본값을 사용하는 셀에 적용합니다.'
        : '이 표의 기본 안쪽 여백을 변경할 수 없습니다.',
    );
    diagonalFields?.setDisabled(disposed || busy || stale || composing);
    fill.disabled = blocked || fillMode.value === 'none';
    for (const [mode, inputs] of [
      ['hatch', [hatchColor, hatchStyle]],
      ['linear', gradientInputs],
    ] as const) {
      const active = fillMode.value === mode;
      for (const input of inputs) {
        input.disabled = blocked || !active;
        if (input.parentElement) input.parentElement.hidden = !active;
      }
    }
    vertical.disabled = blocked || !alignmentAvailable;
    apply.disabled = disposed || busy || stale || composing || !!error;
    status.textContent = stale ? '선택이나 문서가 바뀌었습니다. 창을 다시 여세요.' : (error ?? '');
  }
  for (const [axis, input] of [
    ['width', width],
    ['height', height],
  ] as const)
    input.addEventListener('input', () => {
      if (!busy && !stale && !writeReason) sizes.edit(axis, input.value);
      refresh();
    });
  fill.addEventListener('input', () => {
    if (!busy && !stale && !writeReason && fillMode.value === '' && fill.value)
      fillMode.value = 'solid';
  });
  for (const input of [
    vertical,
    fillMode,
    fill,
    hatchColor,
    hatchStyle,
    ...gradientInputs,
    style,
    borderWidth,
    borderColor,
  ]) {
    input.addEventListener('input', refresh);
    input.addEventListener('change', refresh);
  }
  unit.addEventListener('change', () => {
    if (!busy && !stale && !writeReason && sizes.changeUnit(unit.value as CellSizeUnit)) {
      width.value = sizes.read().width;
      height.value = sizes.read().height;
    } else unit.value = sizes.read().unit;
    refresh();
  });
  layer.element.addEventListener('compositionstart', () => {
    composing = true;
    refresh();
  });
  layer.element.addEventListener('compositionend', () => {
    composing = false;
    refresh();
  });
  apply.addEventListener('click', (event) => {
    if (!apply.disabled && !(event as any).isComposing) callbacks.apply(patch());
  });
  cancel.addEventListener('click', callbacks.dismiss);
  refresh();
  layer.show(width);
  return {
    element: layer.element,
    focus: () => width.focus(),
    setBusy(value: boolean) {
      busy = value;
      refresh();
    },
    setStale() {
      stale = true;
      refresh();
    },
    setStatus(value: string) {
      status.textContent = value;
    },
    destroy() {
      disposed = true;
      layer.destroy();
    },
  };
}
