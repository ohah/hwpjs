import type { CellInsetsValue, CellInsetsPatch } from '@hwpjs/core';
import { formatCellSize, parseCellSize, type CellSizeUnit } from './table-cell-size-units.ts';
import { exactParagraphNumber } from './paragraph-shape-number.ts';

export const cellInsetsAxes = ['left', 'right', 'top', 'bottom'] as const;
type Axis = (typeof cellInsetsAxes)[number];
type InsetsAxes = CellInsetsValue['effective'];

/** UI draft only: untouched rounded labels retain exact Native values. */
export function createCellInsetsAxesDraft(initial: InsetsAxes) {
  let unit: CellSizeUnit = 'mm';
  const fields = initial.map((value) => ({
    value: value as number | null,
    text: formatCellSize(value, unit),
  }));
  return {
    read: () => ({ unit, text: fields.map((field) => field.text) }),
    values: () => fields.map((field) => field.value),
    changed: () => fields.some((field, i) => field.value !== initial[i]),
    edit(axis: Axis, text: string) {
      const i = cellInsetsAxes.indexOf(axis);
      if (i < 0) throw Error('InvalidCellInsetsPatch');
      const f = fields[i];
      if (text === f.text) return;
      const parsed = parseCellSize(text, unit);
      const label = exactParagraphNumber(text, 100);
      const same = parsed !== null && label === exactParagraphNumber(f.text, 100);
      const originalLabel = formatCellSize(initial[i], unit);
      f.text = text;
      if (parsed === 0 && text !== originalLabel) f.value = 0;
      else if (!same)
        f.value =
          parsed !== null && label === exactParagraphNumber(originalLabel, 100)
            ? initial[i]
            : parsed;
    },
    changeUnit(next: CellSizeUnit) {
      if (!['pt', 'mm'].includes(next) || fields.some((f) => f.value === null)) return false;
      unit = next;
      for (const f of fields) f.text = formatCellSize(f.value!, unit);
      return true;
    },
  };
}

export function createCellInsetsDraft(original: CellInsetsValue) {
  let mode = original.mode;
  const fields = createCellInsetsAxesDraft(original.effective);
  function patch(): CellInsetsPatch {
    const values = mode === 'inherit' ? original.tableDefaults : fields.values();
    if (mode === 'custom' && values.some((value) => value === null || value > 32767))
      throw Error('InvalidCellInsetsPatch');
    // Vertical insets make the row taller, so only the width has to leave room.
    const [left, right] = values as readonly number[];
    if (original.frame.width <= left + right) throw Error('InvalidCellInsetsInnerBox');
    if (mode === 'inherit') return Object.freeze({ mode });
    const out: { mode: 'custom'; left?: number; right?: number; top?: number; bottom?: number } = {
      mode,
    };
    cellInsetsAxes.forEach((axis, i) => {
      const value = values[i]!;
      if (value !== original.effective[i]) out[axis] = value;
    });
    return Object.freeze(out);
  }
  return {
    read() {
      const { unit, text } = fields.read();
      return {
        mode,
        unit,
        text:
          mode === 'inherit'
            ? original.tableDefaults.map((value) => formatCellSize(value, unit))
            : text,
      };
    },
    setMode(value: 'inherit' | 'custom') {
      if (!['inherit', 'custom'].includes(value)) throw Error('InvalidCellInsetsPatch');
      mode = value;
    },
    edit(axis: Axis, text: string) {
      if (mode === 'custom') fields.edit(axis, text);
    },
    changeUnit: fields.changeUnit,
    changed: () => mode !== original.mode || (mode === 'custom' && fields.changed()),
    patch,
  };
}
