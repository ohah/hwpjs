import { checkedHwp5ScatterLiterals } from '../../js/hwp5-chart-literal-edit.mjs';

// Presentation only: these cell IDs are never Native point ordinals or edit leases.
// The eventual format adapter must obtain edit authority separately.
export function createHwp5LiteralGridProjection(input, scatter = false) {
  const fail = () => {
    throw Error('InvalidHwp5LiteralGrid');
  };
  const data = scatter ? checkedHwp5ScatterLiterals(input) : input;
  const categories = data?.categories,
    series = data?.series;
  if (
    !Array.isArray(categories) ||
    !Array.isArray(series) ||
    (!scatter && categories.length === 0) ||
    categories.length > 4096 ||
    series.length === 0 ||
    series.length > 64 ||
    categories.length * series.length > 16384
  )
    fail();
  const text = (value) => {
    if (typeof value !== 'string' || /[\uD800-\uDFFF]/u.test(value)) fail();
    return value;
  };
  // Array.from visits sparse slots; do not silently omit missing source values.
  const labels = Array.from(categories, text);
  const sources = scatter
    ? series
    : Array.from(series, (item) => {
        if (!item || !Array.isArray(item.values) || item.values.length !== labels.length) fail();
        return { name: text(item.name), values: Array.from(item.values, text) };
      });
  const points = [],
    addresses = [],
    locations = new Map(),
    rows = [];
  const axes = ['x', 'y'];
  const columns = scatter
    ? sources.flatMap(({ name }) =>
        axes.map((axis) => ({ label: name + ' ' + axis.toUpperCase() })),
      )
    : [{ label: '범주' }, ...sources.map((item) => ({ label: item.name }))];
  const add = (value, address, row, column, cells) => {
    const id = points.length;
    points.push(
      Object.freeze({
        kind: 'hwp5_literal_' + (address.kind === 'coordinate' ? address.axis : address.kind),
        value,
      }),
    );
    addresses.push(Object.freeze({ ...address, expected: value }));
    cells.set(column, [id]);
    locations.set(id, { index: row, row, column });
  };
  const rowCount = scatter
    ? Math.max(...sources.map((source) => source.values.length))
    : labels.length;
  for (let index = 0; index < rowCount; index++) {
    const cells = new Map();
    if (!scatter) add(labels[index], { kind: 'category', category: index }, index, 0, cells);
    sources.forEach((source, series) => {
      if (index >= source.values.length) return;
      if (scatter) {
        axes.forEach((axis, offset) => {
          add(
            (axis === 'x' ? source.x_values : source.values)[index],
            { kind: 'coordinate', axis, series, point: index },
            index,
            series * 2 + offset,
            cells,
          );
        });
      } else {
        add(
          source.values[index],
          { kind: 'value', series, category: index },
          index,
          series + 1,
          cells,
        );
      }
    });
    rows.push({ index, cells });
  }
  const chart = Object.freeze({ values: Object.freeze({ points: Object.freeze(points) }) });
  const model = { columns, rows, locations };
  return Object.freeze({
    chart,
    projectModel(value) {
      if (value == null) return { columns: [], rows: [], locations: new Map() };
      if (value !== chart) throw Error('ForeignHwp5LiteralGridProjection');
      return model;
    },
    cellAddress(id) {
      if (!Number.isSafeInteger(id) || id < 0 || id >= addresses.length) return null;
      return addresses[id];
    },
  });
}
