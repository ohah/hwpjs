import type { CellInsetsPatch, CellInsetsValue } from '@hwpjs/core';
import {
  createCellInsetsFields,
  createTableDefaultInsetsFields,
} from './table-cell-insets-fields.ts';
import type { OriginalCellAlignment } from '@hwpjs/core';
import './table-cell-properties.css';
import { createDialogLayer } from './dialog-layer.ts';
import { createCellSizeUnitDraft, type CellSizeUnit } from './table-cell-size-units.ts';
import {
  tableCellDimensions,
  tableCellReason,
  type TableCellCapture,
  type TableCellDraft,
  type TableDefaultInsetsPatch,
  type TableCaptionPosition,
} from './table-cell-properties-port.ts';

export function createTableCellPropertiesView(
  root: HTMLElement,
  capture: TableCellCapture,
  callbacks: {
    apply: (draft: TableCellDraft) => void;
    dismiss: () => void;
    appearance?: () => void;
    appearanceEnabled?: boolean;
    insets?: {
      observation?: CellInsetsValue;
      editable: boolean;
      bindDialog?(element: HTMLDialogElement): boolean;
      apply(patch: CellInsetsPatch): void;
    };
    tableDefaultInsets?: {
      margins: CellInsetsValue['effective'];
      bindDialog(element: HTMLDialogElement): boolean;
      apply(patch: TableDefaultInsetsPatch): void;
    };
    captionSide?: {
      value: TableCaptionPosition;
      bindDialog(element: HTMLDialogElement): boolean;
      apply(side: TableCaptionPosition): void;
    };
    verticalAlignment?: {
      value: OriginalCellAlignment | null | 'mixed';
      cellCount?: number;
      prepareDialog?(element: HTMLDialogElement): void;
      bindDialog(element: HTMLDialogElement): boolean;
      apply(value: OriginalCellAlignment): void;
    };
  },
) {
  const layer = createDialogLayer(root, {
    role: 'table-cell-properties-dialog',
    title: '표/셀 속성',
    mode: 'modal',
    onDismiss: callbacks.dismiss,
  });
  layer.element.classList.add('hwp-table-cell-properties-dialog');
  layer.body.classList.add('hwp-table-cell-properties-body');
  const doc = root.ownerDocument;
  const width = doc.createElement('input'),
    height = doc.createElement('input'),
    mode = doc.createElement('select'),
    unit = doc.createElement('select');
  const status = doc.createElement('p'),
    note = doc.createElement('p'),
    apply = doc.createElement('button'),
    cancel = doc.createElement('button'),
    unitNote = doc.createElement('p'),
    appearance = callbacks.appearance ? doc.createElement('button') : undefined;
  const cellCount = callbacks.verticalAlignment?.cellCount ?? 1;
  const batch = cellCount > 1;
  const geometry = capture.cell ?? { width: 0, height: 0 };
  const sizes = createCellSizeUnitDraft(geometry);
  const vertical = doc.createElement('select'),
    verticalGroup = doc.createElement('fieldset'),
    verticalLegend = doc.createElement('legend'),
    verticalLabel = doc.createElement('label'),
    verticalHint = doc.createElement('p');
  vertical.dataset.role = 'cell-vertical-alignment';
  vertical.setAttribute('aria-label', '셀 세로 정렬');
  verticalLegend.textContent = '셀 세로 정렬';
  verticalLabel.textContent = '세로 정렬';
  verticalLabel.classList.add('hwp-table-cell-properties-field');
  const observedAlignment = callbacks.verticalAlignment?.value;
  const knownAlignment = (value: unknown): value is OriginalCellAlignment =>
    value === 'TOP' || value === 'CENTER' || value === 'BOTTOM';
  const originalAlignment = knownAlignment(observedAlignment) ? observedAlignment : '';
  const placeholder = doc.createElement('option');
  placeholder.value = '';
  placeholder.textContent =
    observedAlignment === 'mixed'
      ? '여러 값'
      : observedAlignment === null
        ? '미지정'
        : '확인할 수 없음';
  placeholder.disabled = true;
  vertical.append(placeholder);
  for (const [value, text] of [
    ['TOP', '위쪽'],
    ['CENTER', '가운데'],
    ['BOTTOM', '아래쪽'],
  ] as const) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = text;
    vertical.append(option);
  }
  vertical.value = originalAlignment;
  vertical.disabled = true;
  let verticalAvailable = false;
  verticalHint.classList.add('hwp-table-cell-properties-hint');
  verticalHint.dataset.role = 'cell-vertical-alignment-hint';
  verticalLabel.append(vertical);
  verticalGroup.className = 'hwp-table-cell-properties-group';
  verticalGroup.append(verticalLegend, verticalLabel, verticalHint);
  const captionGroup = !batch && callbacks.captionSide ? doc.createElement('fieldset') : undefined;
  const captionSelect = doc.createElement('select');
  const captionApply = doc.createElement('button');
  const captionOptions: readonly (readonly [TableCaptionPosition, string])[] =
    callbacks.captionSide?.value === 'left' || callbacks.captionSide?.value === 'right'
      ? [
          ['left', '표 왼쪽'],
          ['right', '표 오른쪽'],
        ]
      : [
          ['top', '표 위'],
          ['bottom', '표 아래'],
        ];
  const isCaptionOption = (side: string): side is TableCaptionPosition =>
    captionOptions.some(([value]) => value === side);
  let captionAvailable = false;
  if (captionGroup && callbacks.captionSide) {
    const legend = doc.createElement('legend');
    legend.textContent = '표 캡션 위치';
    captionGroup.className = 'hwp-table-cell-properties-group';
    captionSelect.dataset.role = 'table-caption-side';
    captionSelect.setAttribute('aria-label', '표 캡션 위치');
    for (const [value, text] of captionOptions) {
      const option = doc.createElement('option');
      option.value = value;
      option.textContent = text;
      captionSelect.append(option);
    }
    captionSelect.value = callbacks.captionSide.value;
    captionApply.type = 'button';
    captionApply.dataset.role = 'apply-table-caption-side';
    captionApply.textContent = '캡션 위치 적용';
    captionGroup.append(legend, captionSelect, captionApply);
  }
  const captionChanged = () =>
    captionAvailable && captionSelect.value !== callbacks.captionSide?.value;
  const insetFields = createCellInsetsFields(doc, callbacks.insets?.observation, refresh);
  const tableInsets =
    !batch && callbacks.tableDefaultInsets
      ? createTableDefaultInsetsFields(doc, callbacks.tableDefaultInsets.margins, refresh)
      : undefined;
  let tableInsetsAvailable = false;
  const tableInsetsChanged = () => tableInsetsAvailable && tableInsets?.changed();
  let insetsAvailable = false;
  const insetsChanged = () => insetsAvailable && insetFields.changed();
  const verticalChanged = () => verticalAvailable && vertical.value !== originalAlignment;
  let unitBlocked = false;
  let busy = false,
    composing = false,
    disposed = false,
    stale: string | null = null;
  width.type = height.type = 'text';
  width.inputMode = height.inputMode = 'decimal';
  width.value = sizes.read().width;
  height.value = sizes.read().height;
  width.dataset.role = 'cell-width';
  height.dataset.role = 'cell-height';
  mode.dataset.role = 'cell-size-mode';
  unit.dataset.role = 'cell-size-unit';
  for (const value of ['mm', 'pt']) {
    const option = doc.createElement('option');
    option.value = option.textContent = value;
    unit.append(option);
  }
  unit.value = 'mm';
  const dimensions = doc.createElement('fieldset'),
    legend = doc.createElement('legend');
  dimensions.className = 'hwp-table-cell-properties-group';
  legend.textContent = '셀 크기';
  dimensions.append(legend);
  if (!batch) layer.body.append(dimensions);
  const captions = new Map<HTMLElement, HTMLElement>();
  for (const [input, label] of [
    [unit, '단위'],
    [width, '셀 너비 (mm)'],
    [height, '셀 높이 (mm)'],
    [mode, '너비 적용 범위'],
  ] as const) {
    const field = doc.createElement('label');
    field.classList.add('hwp-table-cell-properties-field');
    const caption = doc.createElement('span');
    caption.textContent = label;
    field.append(caption);
    captions.set(input, caption);
    if (input === unit) field.classList.add('hwp-table-cell-properties-unit');
    input.setAttribute('aria-label', label);
    field.append(input);
    dimensions.append(field);
  }
  for (const [value, label] of [
    ['cell', '선택 셀만'],
    ['column', '공유 열 경계와 관련 병합 셀'],
  ] as const) {
    const option = doc.createElement('option');
    option.value = value;
    option.textContent = label;
    option.disabled = value === 'column' && !capture.columnAvailable;
    mode.append(option);
  }
  mode.value = 'cell';
  unitNote.textContent = 'mm 값은 문서의 최소 단위로 반올림됩니다.';
  unitNote.dataset.role = 'cell-size-unit-note';
  unitNote.classList.add('hwp-table-cell-properties-hint');
  dimensions.append(unitNote);
  note.textContent = '셀 높이는 내용에 따라 지정한 값보다 늘어날 수 있습니다.';
  if (!capture.columnAvailable)
    note.textContent +=
      ' 공유 열 경계: ' + tableCellReason(capture.columnReason ?? 'CellSizeBatchApiUnavailable');
  note.classList.add('hwp-table-cell-properties-hint');
  status.classList.add('hwp-table-cell-properties-status');
  status.dataset.role = 'cell-properties-status';
  status.setAttribute('role', 'status');
  apply.type = cancel.type = 'button';
  apply.textContent = '확인';
  cancel.textContent = '취소';
  apply.dataset.role = 'cell-properties-apply';
  cancel.dataset.role = 'cell-properties-cancel';
  if (appearance) {
    appearance.type = 'button';
    appearance.textContent = '테두리/배경…';
    appearance.dataset.role = 'cell-properties-appearance';
    appearance.addEventListener('click', (event) => {
      if (!disposed && !appearance.disabled && !(event as any).isComposing)
        callbacks.appearance?.();
    });
  }
  const draft = (): TableCellDraft => ({
    ...sizes.points(),
    mode: mode.value as TableCellDraft['mode'],
  });
  const blocked = () => batch || disposed || busy || !!capture.writeReason || !!stale;
  function refresh() {
    const selectedUnit = sizes.read().unit;
    for (const [field, label] of [
      [width, '셀 너비'],
      [height, '셀 높이'],
    ] as const) {
      const caption = `${label} (${selectedUnit})`;
      captions.get(field)!.textContent = caption;
      field.setAttribute('aria-label', caption);
    }
    unitNote.hidden = selectedUnit !== 'mm';
    let invalid = '';
    let dimensionsChanged = false;
    try {
      const size = tableCellDimensions(draft(), geometry);
      dimensionsChanged = size.width !== geometry.width || size.height !== geometry.height;
      if (!dimensionsChanged) invalid = '변경한 값이 없습니다.';
    } catch {
      dimensionsChanged = true;
      invalid = unitBlocked
        ? '단위를 바꾸기 전에 올바른 크기를 입력하세요.'
        : `0 이상 ${selectedUnit} 값으로 입력하세요. 0.01${selectedUnit} 단위만 허용하며 공유 열 너비는 양수여야 합니다.`;
    }
    if (batch) {
      dimensionsChanged = false;
      invalid = '변경할 세로 정렬을 선택하세요.';
    }
    let reason =
      stale ??
      capture.writeReason ??
      (mode.value === 'column' && !capture.columnAvailable
        ? (capture.columnReason ?? 'CellSizeBatchApiUnavailable')
        : null);
    if (verticalChanged()) {
      reason = stale;
      invalid = dimensionsChanged
        ? '크기와 세로 정렬은 함께 적용할 수 없습니다. 한쪽 값을 되돌린 뒤 적용하세요.'
        : !knownAlignment(vertical.value)
          ? '지원하는 세로 정렬을 선택하세요.'
          : '';
    }
    if (insetsChanged()) {
      reason = stale;
      invalid =
        dimensionsChanged || verticalChanged() ? '크기·정렬·안쪽 여백은 한 항목씩 적용하세요.' : '';
      try {
        insetFields.patch();
      } catch {
        invalid = '안쪽 여백은 0 이상 허용 범위로 입력하고 내용 영역을 남겨주세요.';
      }
    }
    if (tableInsetsChanged()) {
      reason = stale;
      invalid =
        dimensionsChanged || verticalChanged() || insetsChanged()
          ? '표 기본 안쪽 여백은 다른 속성 변경과 따로 적용하세요.'
          : '';
      if (!invalid) {
        try {
          tableInsets!.patch();
        } catch {
          invalid = '표 기본 안쪽 여백은 0 이상 허용 범위로 입력하세요.';
        }
      }
    }
    tableInsets?.setControls(
      disposed || busy || !!stale || !tableInsetsAvailable,
      tableInsetsAvailable
        ? '이 표에서 기본값을 사용하는 셀에 적용합니다.'
        : '이 표의 기본 안쪽 여백을 변경할 수 없습니다.',
    );
    const insetsBlocked = batch || disposed || busy || composing || !!stale || !insetsAvailable;
    insetFields.setControls(
      insetsBlocked,
      insetsAvailable
        ? '현재 원본 셀 하나에 적용합니다. 다른 속성과 따로 적용하세요.'
        : '현재 셀의 안쪽 여백을 변경할 수 없습니다.',
    );
    vertical.disabled = disposed || busy || composing || !!stale || !verticalAvailable;
    verticalHint.textContent = verticalAvailable
      ? batch
        ? `선택한 셀 ${cellCount}개에 같은 정렬을 적용합니다.`
        : '현재 원본 셀 하나에 적용합니다. 크기와 세로 정렬은 따로 적용하세요.'
      : '현재 셀의 세로 정렬을 변경할 수 없습니다.';
    const otherDraft =
      dimensionsChanged || verticalChanged() || insetsChanged() || tableInsetsChanged();
    const captionBlocked = disposed || busy || composing || !!stale || !captionAvailable;
    captionSelect.disabled = captionBlocked;
    captionApply.disabled =
      captionBlocked || !captionChanged() || !!otherDraft || !isCaptionOption(captionSelect.value);
    if (captionChanged()) {
      reason = stale;
      invalid = otherDraft ? '표 캡션 위치는 다른 속성 변경과 따로 적용하세요.' : '';
    }
    apply.disabled = disposed || busy || composing || !!reason || !!invalid || captionChanged();
    for (const field of [width, height, mode]) field.disabled = blocked();
    unit.disabled = blocked() || composing;
    status.textContent = reason ? tableCellReason(reason) : invalid;
    if (appearance)
      appearance.disabled =
        disposed ||
        busy ||
        composing ||
        !!stale ||
        draft().dirty?.width === true ||
        draft().dirty?.height === true ||
        callbacks.appearanceEnabled === false ||
        verticalChanged() ||
        insetsChanged() ||
        tableInsetsChanged() === true ||
        captionChanged();
    cancel.textContent = busy ? '닫기 (접수된 작업은 계속)' : '취소';
  }
  for (const [axis, input] of [
    ['width', width],
    ['height', height],
  ] as const) {
    const edit = () => {
      if (blocked()) return;
      sizes.edit(axis, input.value);
      unitBlocked = false;
      refresh();
    };
    input.addEventListener('input', edit);
    input.addEventListener('change', edit);
  }
  for (const event of ['input', 'change']) mode.addEventListener(event, refresh);
  vertical.addEventListener('change', refresh);
  captionSelect.addEventListener('change', refresh);
  captionApply.addEventListener('click', () => {
    const side = captionSelect.value;
    if (!captionApply.disabled && isCaptionOption(side)) callbacks.captionSide?.apply(side);
  });
  unit.addEventListener('change', (event) => {
    if (blocked() || composing || (event as any).isComposing) {
      unit.value = sizes.read().unit;
      return;
    }
    let valid = true;
    try {
      tableCellDimensions(draft(), geometry);
    } catch {
      valid = false;
    }
    if (!valid || !sizes.changeUnit(unit.value as CellSizeUnit)) {
      unitBlocked = true;
      unit.value = sizes.read().unit;
    } else {
      unitBlocked = false;
      width.value = sizes.read().width;
      height.value = sizes.read().height;
    }
    refresh();
  });
  layer.element.addEventListener('compositionstart', () => {
    composing = true;
    refresh();
  });
  layer.element.addEventListener('compositionend', () => {
    composing = false;
    if (!blocked()) {
      sizes.edit('width', width.value);
      sizes.edit('height', height.value);
      unitBlocked = false;
    }
    refresh();
  });
  apply.addEventListener('click', (event) => {
    if (disposed || apply.disabled || (event as any).isComposing) return;
    if (tableInsetsChanged()) {
      callbacks.tableDefaultInsets?.apply(tableInsets!.patch());
    } else if (insetsChanged()) {
      callbacks.insets?.apply(insetFields.patch());
    } else if (verticalChanged()) {
      if (knownAlignment(vertical.value)) callbacks.verticalAlignment?.apply(vertical.value);
    } else if (!batch) callbacks.apply(draft());
  });
  cancel.addEventListener('click', callbacks.dismiss);
  layer.body.append(verticalGroup, insetFields.element);
  if (tableInsets) layer.body.append(tableInsets.element);
  if (captionGroup) layer.body.append(captionGroup);
  if (!batch) layer.body.append(note);
  layer.body.append(status);
  if (appearance) layer.footer.append(appearance);
  layer.footer.append(apply, cancel);
  layer.setDefaultButton(apply);
  refresh();
  try {
    layer.show(batch ? cancel : width, callbacks.verticalAlignment?.prepareDialog);
  } catch (error) {
    layer.destroy();
    throw error;
  }
  // The Surface accepts only this connected, open modal.
  if (
    capture.writeReason !== 'ReadOnlyDocument' &&
    capture.writeReason !== 'HistoryRecoveryRequired' &&
    callbacks.verticalAlignment &&
    (observedAlignment === null ||
      (batch && observedAlignment === 'mixed') ||
      knownAlignment(observedAlignment))
  ) {
    try {
      verticalAvailable = callbacks.verticalAlignment.bindDialog(layer.element);
    } catch {
      verticalAvailable = false;
    }
  }
  if (
    !batch &&
    callbacks.insets?.editable &&
    callbacks.insets.observation &&
    !['ReadOnlyDocument', 'HistoryRecoveryRequired'].includes(capture.writeReason ?? '')
  ) {
    try {
      insetsAvailable = callbacks.insets.bindDialog?.(layer.element) === true;
    } catch {
      insetsAvailable = false;
    }
  }
  if (
    tableInsets &&
    callbacks.tableDefaultInsets &&
    !['ReadOnlyDocument', 'HistoryRecoveryRequired'].includes(capture.writeReason ?? '')
  ) {
    try {
      tableInsetsAvailable = callbacks.tableDefaultInsets.bindDialog(layer.element);
    } catch {
      tableInsetsAvailable = false;
    }
  }
  if (
    captionGroup &&
    callbacks.captionSide &&
    !['ReadOnlyDocument', 'HistoryRecoveryRequired'].includes(capture.writeReason ?? '')
  ) {
    try {
      captionAvailable = callbacks.captionSide.bindDialog(layer.element);
    } catch {
      captionAvailable = false;
    }
    captionGroup.hidden = !captionAvailable;
  }
  refresh();
  return {
    focus: () => (batch ? (verticalAvailable ? vertical : cancel) : width).focus(),
    setBusy(value: boolean) {
      busy = value;
      refresh();
    },
    setStale(value: string) {
      stale = value;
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
export type TableCellPropertiesView = ReturnType<typeof createTableCellPropertiesView>;
