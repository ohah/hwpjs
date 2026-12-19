import {
  HWP5_CHART_LITERAL_DOUGHNUT_PROFILE,
  hwp5ChartLiteralOfPieType,
} from './hwp5-chart-literal-profiles.mjs';
import { checkedHwp5PieValues, checkedHwp5SplitPieValues } from './hwp5-chart-pie-create.mjs';

// Raw decimal drafts remain strings; this validation grants no edit authority.
export function checkedHwp5PieLiteralEdits(literals, edits, profile) {
  const rows = literals?.series;
  if (
    !Array.isArray(rows) ||
    !rows.length ||
    rows.length > (profile === HWP5_CHART_LITERAL_DOUGHNUT_PROFILE ? 64 : 1)
  )
    throw Error('UnsupportedChartLiteralEditProfile');
  const values = rows.map((row) => {
    if (!Array.isArray(row.values) || row.values.length !== literals.categories.length)
      throw Error('UnsupportedChartLiteralEditProfile');
    return [...row.values];
  });
  for (const edit of edits) {
    if (!edit.value) continue;
    const { series, category, value } = edit.value;
    if (
      !Number.isSafeInteger(series) ||
      series < 0 ||
      series >= values.length ||
      !Number.isSafeInteger(category) ||
      category < 0 ||
      category >= values[series].length
    )
      throw Error('InvalidChartPointIndex');
    values[series][category] = value;
  }
  if (hwp5ChartLiteralOfPieType(profile)) checkedHwp5SplitPieValues(values[0]);
  else for (const row of values) checkedHwp5PieValues(row);
  return edits;
}
