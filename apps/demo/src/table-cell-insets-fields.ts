import type { CellInsetsValue } from '@hwpjs/core';
import { createCellInsetsDraft, cellInsetsAxes } from './table-cell-insets-draft.ts';
import type { CellSizeUnit } from './table-cell-size-units.ts';

export function createCellInsetsFields(
  doc: Document,
  observation: CellInsetsValue | undefined,
  refresh: () => void,
) {
  const insetsGroup = doc.createElement('fieldset'),
    insetsLegend = doc.createElement('legend'),
    insetsMode = doc.createElement('select'),
    insetsUnit = doc.createElement('select'),
    insetsHint = doc.createElement('p');
  insetsGroup.className = 'hwp-table-cell-properties-group';
  insetsLegend.textContent = '셀 안쪽 여백';
  insetsGroup.append(insetsLegend);
  insetsMode.dataset.role = 'cell-insets-mode';
  insetsMode.setAttribute('aria-label', '안쪽 여백 적용 방식');
  for (const [value, text] of [
    ['', '확인할 수 없음'],
    ['inherit', '표 기본값 사용'],
    ['custom', '이 셀에 직접 지정'],
  ]) {
    const o = doc.createElement('option');
    o.value = value;
    o.textContent = text;
    o.disabled = value === '';
    insetsMode.append(o);
  }
  for (const value of ['mm', 'pt']) {
    const o = doc.createElement('option');
    o.value = o.textContent = value;
    insetsUnit.append(o);
  }
  insetsUnit.dataset.role = 'cell-insets-unit';
  insetsUnit.setAttribute('aria-label', '안쪽 여백 단위');
  const insetDraft = observation ? createCellInsetsDraft(observation) : undefined;
  const insetFields = cellInsetsAxes.map((axis, i) => {
    const input = doc.createElement('input'),
      label = doc.createElement('label');
    label.className = 'hwp-table-cell-properties-field';
    label.textContent = ['왼쪽', '오른쪽', '위쪽', '아래쪽'][i];
    input.type = 'text';
    input.inputMode = 'decimal';
    input.dataset.role = `cell-insets-${axis}`;
    input.setAttribute('aria-label', `안쪽 여백 ${label.textContent}`);
    label.append(input);
    return { input, label, axis };
  });
  insetsGroup.append(insetsMode, insetsUnit);
  for (const field of insetFields) insetsGroup.append(field.label);
  insetsGroup.append(insetsHint);
  function paintInsets() {
    const value = insetDraft?.read();
    insetsMode.value = value?.mode ?? '';
    insetsUnit.value = value?.unit ?? 'mm';
    insetFields.forEach((f, i) => {
      f.input.value = value?.text[i] ?? '';
      f.input.placeholder = value ? '' : '확인할 수 없음';
    });
  }
  paintInsets();
  insetsMode.addEventListener('change', () => {
    if (!insetsMode.disabled && insetDraft) {
      insetDraft.setMode(insetsMode.value as 'inherit' | 'custom');
      paintInsets();
      refresh();
    }
  });
  insetsUnit.addEventListener('change', () => {
    if (!insetsUnit.disabled && insetDraft) {
      insetDraft.changeUnit(insetsUnit.value as CellSizeUnit);
      paintInsets();
      refresh();
    }
  });
  for (const f of insetFields)
    f.input.addEventListener('input', () => {
      if (!f.input.disabled && insetDraft) {
        insetDraft.edit(f.axis, f.input.value);
        refresh();
      }
    });
  return {
    element: insetsGroup,
    changed: () => insetDraft?.changed() === true,
    patch: () => insetDraft!.patch(),
    setControls(blocked: boolean, text: string) {
      insetsMode.disabled = insetsUnit.disabled = blocked;
      for (const f of insetFields)
        f.input.disabled = blocked || insetDraft?.read().mode !== 'custom';
      insetsHint.textContent = text;
    },
  };
}
