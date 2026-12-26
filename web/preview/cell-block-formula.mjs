// Calculations that go into the empty last cells of a block.
const numeric = (text) => {
  const plain = text.replaceAll(',', '').trim();
  return /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(plain) ? Number(plain) : null;
};
const results = {
  SUM: (values) => values.reduce((sum, value) => sum + value, 0),
  AVG: (values) => values.reduce((sum, value) => sum + value, 0) / values.length,
  PRODUCT: (values) => values.reduce((product, value) => product * value, 1),
};
/** Six digits, and all of those of a whole number. */
export function formulaText(value) {
  const exact = Number(value.toPrecision(12));
  const text = Number.isInteger(exact) ? String(exact) : String(Number(exact.toPrecision(6)));
  const [whole, rest] = text.split('.');
  return /e/.test(text) ? text : whole.replace(/\B(?=(\d{3})+$)/g, ',') + (rest ? `.${rest}` : '');
}
/** The letters of a column, as in a spreadsheet. */
export function columnName(column) {
  let name = '';
  for (let rest = column + 1; rest > 0; rest = Math.floor((rest - 1) / 26))
    name = String.fromCharCode(65 + ((rest - 1) % 26)) + name;
  return name;
}

/**
 * The calculations of a block: over the numbers above an empty cell of its last row, and over those
 * before an empty cell of its last column. `textOf` gives the text of a cell. A row that gets its
 * result here counts for the column behind it.
 */
export function blockFormulas(cells, textOf, name) {
  const calculate = results[name];
  const at = new Map(cells.map((cell) => [`${cell.row}:${cell.column}`, cell]));
  const value = new Map();
  for (const cell of cells) {
    const text = textOf(cell);
    value.set(cell, { empty: text.trim() === '', number: numeric(text) });
  }
  const rows = cells.map((cell) => cell.row),
    columns = cells.map((cell) => cell.column);
  const edges = { row: Math.max(...rows), column: Math.max(...columns) },
    first = { row: Math.min(...rows), column: Math.min(...columns) };
  const formulas = [];
  const put = (cell, over) => {
    const numbers = over.filter((other) => value.get(other)?.number != null);
    if (!numbers.length) return;
    const result = calculate(numbers.map((other) => value.get(other).number));
    if (!Number.isFinite(result)) return;
    const name_ = (other) => `${columnName(other.column)}${other.row + 1}`;
    formulas.push({
      cell,
      expression: `=${name}(${name_(numbers[0])}:${name_(numbers.at(-1))})`,
      format: '%g,',
      text: formulaText(result),
    });
    value.set(cell, { empty: false, number: result });
  };
  const line = (from, to, find) =>
    Array.from({ length: Math.max(0, to - from) }, (_, index) => at.get(find(from + index))).filter(
      Boolean,
    );
  if (edges.column > first.column)
    for (let row = first.row; row < Math.max(edges.row, first.row + 1); row++) {
      const cell = at.get(`${row}:${edges.column}`);
      if (cell && value.get(cell).empty)
        put(
          cell,
          line(first.column, edges.column, (column) => `${row}:${column}`),
        );
    }
  if (edges.row > first.row)
    for (let column = first.column; column <= edges.column; column++) {
      const cell = at.get(`${edges.row}:${column}`);
      if (cell && value.get(cell).empty)
        put(
          cell,
          line(first.row, edges.row, (row) => `${row}:${column}`),
        );
    }
  return formulas;
}
