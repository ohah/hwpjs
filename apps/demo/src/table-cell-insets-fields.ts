import type { CellInsetsValue, OriginalTableDefaultInsetsPatch } from '@hwpjs/core';
import {
  createCellInsetsAxesDraft,
  createCellInsetsDraft,
  cellInsetsAxes,
} from './table-cell-insets-draft.ts';
import { checkedOriginalTableDefaultInsetsPatch } from '../../../js/original-table-default-insets.mjs';
import type { CellSizeUnit } from './table-cell-size-units.ts';

function createAxes(doc: Document, role: string, name: string) {
  const insetsUnit = doc.createElement('select');
  for (const value of ['mm', 'pt']) {
    const o = doc.createElement('option');
    o.value = o.textContent = value;
    insetsUnit.append(o);
  }
  insetsUnit.dataset.role = `${role}-unit`;
  insetsUnit.setAttribute('aria-label', `${name} 단위`);
  const insetFields = cellInsetsAxes.map((axis, i) => {
    const input = doc.createElement('input'),
      label = doc.createElement('label');
    label.className = 'hwp-table-cell-properties-field';
    label.textContent = ['왼쪽', '오른쪽', '위쪽', '아래쪽'][i];
    input.type = 'text';
    input.inputMode = 'decimal';
    input.dataset.role = `${role}-${axis}`;
    input.setAttribute('aria-label', `${name} ${label.textContent}`);
    label.append(input);
    return { input, label, axis };
  });
  return { insetsUnit, insetFields };
}

export function createCellInsetsFields(
  doc: Document,
  observation: CellInsetsValue | undefined,
  refresh: () => void,
) {
  const insetsGroup = doc.createElement('fieldset'),
    insetsLegend = doc.createElement('legend'),
    insetsMode = doc.createElement('select'),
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
  const { insetsUnit, insetFields } = createAxes(doc, 'cell-insets', '안쪽 여백');
  const insetDraft = observation ? createCellInsetsDraft(observation) : undefined;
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

export function createTableDefaultInsetsFields(
  doc: Document,
  margins: CellInsetsValue['effective'],
  refresh: () => void,
) {
  const name = '표 기본 안쪽 여백';
  const group = doc.createElement('fieldset');
  const legend = doc.createElement('legend');
  const hint = doc.createElement('p');
  group.className = 'hwp-table-cell-properties-group';
  legend.textContent = name;
  const { insetsUnit, insetFields } = createAxes(doc, 'table-default-insets', name);
  group.append(legend, insetsUnit, ...insetFields.map((field) => field.label), hint);
  const draft = createCellInsetsAxesDraft(margins);
  function paint() {
    const { unit, text } = draft.read();
    insetsUnit.value = unit;
    insetFields.forEach(({ input }, i) => {
      input.value = text[i];
    });
  }
  paint();
  insetsUnit.addEventListener('change', () => {
    if (!insetsUnit.disabled) {
      if (draft.changeUnit(insetsUnit.value as CellSizeUnit)) paint();
      else insetsUnit.value = draft.read().unit;
      refresh();
    }
  });
  for (const { input, axis } of insetFields) {
    input.addEventListener('input', () => {
      if (!input.disabled) {
        draft.edit(axis, input.value);
        refresh();
      }
    });
  }
  return {
    element: group,
    changed: draft.changed,
    patch(): OriginalTableDefaultInsetsPatch {
      const values = draft.values();
      if (values.some((value) => value === null)) throw Error('InvalidTableDefaultInsetsPatch');
      const sparse = (i: number) => (values[i] === margins[i] ? null : values[i]);
      return checkedOriginalTableDefaultInsetsPatch([sparse(0), sparse(1), sparse(2), sparse(3)]);
    },
    setControls(blocked: boolean, text: string) {
      insetsUnit.disabled = blocked;
      for (const { input } of insetFields) input.disabled = blocked;
      hint.textContent = text;
    },
  };
}
