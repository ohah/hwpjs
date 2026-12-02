import { compareChartDecimals } from './chart-create-decimal.mjs';
import { inlineInsertRecord } from './hwpx-inline-object-record.mjs';

export function checkedHwp5RightValueAxisBounds(input) {
  try {
    const { min, max } = inlineInsertRecord(input, ['min', 'max']);
    if (
      typeof min !== 'string' ||
      typeof max !== 'string' ||
      /\s/u.test(min) ||
      /\s/u.test(max) ||
      !Number.isFinite(Number(min)) ||
      !Number.isFinite(Number(max)) ||
      compareChartDecimals(min, max) >= 0 ||
      !(Number(min) < Number(max)) ||
      !Number.isFinite(Number(max) - Number(min))
    )
      throw Error();
    return Object.freeze({ min, max });
  } catch {
    throw Error('InvalidChartCombinationBounds');
  }
}
