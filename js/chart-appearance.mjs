/** Display-only look of a chart: title owner, legend side, axis lines, text
 * and colors. Older engines leave it out. */
const object = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const optional = (value, valid) => value === null || valid(value);
const node = (value) => Number.isSafeInteger(value) && value > 0 && value <= 0xffffffff;
const count = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
const paint = (value) => typeof value === 'string' && /^(?:none|#[0-9A-F]{6})$/.test(value);
const name = (value) => typeof value === 'string' && value.length > 0 && value.length <= 96;
const flag = (value) => typeof value === 'boolean';
const sides = new Set(['b', 'l', 'r', 't', 'tr']);

const shape = (value) =>
  object(value) &&
  optional(value.fill, paint) &&
  optional(value.line, paint) &&
  optional(value.line_width, count);
const text = (value) =>
  object(value) &&
  optional(value.size, count) &&
  optional(value.font, name) &&
  optional(value.color, paint) &&
  optional(value.bold, flag);
const axis = (value) =>
  object(value) &&
  node(value.node) &&
  flag(value.gridlines) &&
  shape(value.grid) &&
  optional(value.major_unit, (unit) => Number.isFinite(unit) && unit > 0) &&
  optional(value.number_format, name) &&
  shape(value.shape) &&
  text(value.text);
const labels = (value) =>
  object(value) &&
  [value.value, value.percent, value.category, value.series].every(flag) &&
  optional(value.place, name) &&
  optional(value.number_format, name) &&
  text(value.text);

export function validChartAppearance(value) {
  return (
    value === undefined ||
    (object(value) &&
      optional(value.auto_title, node) &&
      flag(value.line_markers) &&
      optional(value.legend, (side) => sides.has(side)) &&
      [value.frame, value.plot].every(shape) &&
      [value.text, value.title_text, value.legend_text].every(text) &&
      Array.isArray(value.axes) &&
      value.axes.every(axis) &&
      Array.isArray(value.series) &&
      value.series.every(
        (row) =>
          object(row) &&
          node(row.node) &&
          shape(row.shape) &&
          optional(row.labels, labels) &&
          optional(row.number_format, name),
      ) &&
      Array.isArray(value.points) &&
      value.points.every(
        (row) => object(row) && node(row.series_node) && count(row.index) && shape(row.shape),
      ))
  );
}
