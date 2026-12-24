import './chart-data-grid.css';

/** A cached number or text of a chart and what it stands for. */
export interface ChartGridPoint {
  readonly kind: string;
  readonly value: string;
  readonly index?: number;
  readonly role?: string;
  readonly series?: number;
}
interface Column {
  readonly series: number;
  readonly role: string;
  readonly cells: Map<number, number>;
}
export interface ChartGrid {
  /** Points with the same meaning share one field. Every list holds ordinals. */
  readonly names: ReadonlyMap<number, readonly number[]>;
  readonly categories: ReadonlyMap<number, readonly number[]>;
  readonly columns: readonly Column[];
  readonly rows: readonly number[];
}

const valueRoles: Record<string, string> = { value: '값', x: 'X', y: 'Y', bubble_size: '크기' };

/**
 * Categories down and series across. Null when the points do not make a table,
 * as with categories in levels or a series that has categories of its own.
 */
export function projectChartGrid(points: readonly ChartGridPoint[]): ChartGrid | null {
  const names = new Map<number, number[]>();
  const categories = new Map<number, number[]>();
  const columns = new Map<string, Column>();
  const rows = new Set<number>();
  const seen = new Set<string>();
  for (const [ordinal, { index, role, series, value }] of points.entries()) {
    if (index === undefined || series === undefined || role === undefined) return null;
    const cell = `${series}:${role}:${index}`;
    if (seen.has(cell)) return null;
    seen.add(cell);
    if (role === 'name') {
      names.set(series, [...(names.get(series) ?? []), ordinal]);
      if (names.get(series)!.length > 1) return null;
    } else if (role === 'category') {
      const shared = categories.get(index) ?? [];
      if (shared.length && points[shared[0]].value !== value) return null;
      categories.set(index, [...shared, ordinal]);
      rows.add(index);
    } else if (role in valueRoles) {
      const key = `${series}:${role}`;
      const column = columns.get(key) ?? { series, role, cells: new Map() };
      column.cells.set(index, ordinal);
      columns.set(key, column);
      rows.add(index);
    } else return null;
  }
  if (!columns.size) return null;
  const order = Object.keys(valueRoles);
  return {
    names,
    categories,
    columns: [...columns.values()].sort(
      (a, b) => a.series - b.series || order.indexOf(a.role) - order.indexOf(b.role),
    ),
    rows: [...rows].sort((a, b) => a - b),
  };
}

/** One field per point ordinal. Shared points return the same element. */
export function createChartDataTable(
  doc: Document,
  points: readonly ChartGridPoint[],
  editable: (point: ChartGridPoint) => boolean,
): { element: HTMLElement; fields: HTMLInputElement[] } | null {
  const grid = projectChartGrid(points);
  if (!grid) return null;
  const fields: HTMLInputElement[] = [];
  const field = (ordinals: readonly number[], name: string) => {
    const input = doc.createElement('input');
    input.type = 'text';
    input.value = points[ordinals[0]].value;
    input.setAttribute('aria-label', name);
    input.dataset.editable = String(ordinals.every((ordinal) => editable(points[ordinal])));
    for (const ordinal of ordinals) fields[ordinal] = input;
    return input;
  };
  const text = (content: string) => {
    const label = doc.createElement('span');
    label.className = 'hwp-chart-data-label';
    label.textContent = content;
    return label;
  };
  const heading = (scope: string, content: HTMLElement) => {
    const cell = doc.createElement('th');
    cell.setAttribute('scope', scope);
    cell.append(content);
    return cell;
  };
  const seriesOrder = [...new Set(grid.columns.map((column) => column.series))];
  const seriesName = (series: number) => {
    const own = grid.names.get(series);
    return own ? points[own[0]].value : `계열 ${seriesOrder.indexOf(series) + 1}`;
  };

  const head = doc.createElement('thead');
  const nameRow = doc.createElement('tr');
  nameRow.append(heading('col', text(grid.categories.size ? '항목' : '번호')));
  const pairs = grid.columns.some((column) => column.role !== 'value');
  for (const series of seriesOrder) {
    const own = grid.names.get(series);
    const cell = heading(
      'col',
      own ? field(own, `계열 ${seriesOrder.indexOf(series) + 1} 이름`) : text(seriesName(series)),
    );
    const width = grid.columns.filter((column) => column.series === series).length;
    if (width > 1) cell.setAttribute('colspan', String(width));
    nameRow.append(cell);
  }
  head.append(nameRow);
  if (pairs) {
    const roleRow = doc.createElement('tr');
    roleRow.append(heading('col', text('')));
    for (const column of grid.columns)
      roleRow.append(heading('col', text(valueRoles[column.role])));
    head.append(roleRow);
  }

  const cells: (HTMLInputElement | null)[][] = [];
  const body = doc.createElement('tbody');
  for (const [position, index] of grid.rows.entries()) {
    const row = doc.createElement('tr');
    const own = grid.categories.get(index);
    const label = own ? points[own[0]].value : String(position + 1);
    const first = own ? field(own, `항목 ${position + 1} 이름`) : null;
    row.append(heading('row', first ?? text(label)));
    const line: (HTMLInputElement | null)[] = [first];
    for (const column of grid.columns) {
      const cell = doc.createElement('td');
      const ordinal = column.cells.get(index);
      const kind = column.role === 'value' ? '' : ` ${valueRoles[column.role]}`;
      const input =
        ordinal === undefined
          ? null
          : field([ordinal], `${seriesName(column.series)}${kind} · ${label}`);
      if (input) cell.append(input);
      row.append(cell);
      line.push(input);
    }
    cells.push(line);
    body.append(row);
  }

  const table = doc.createElement('table');
  table.className = 'hwp-chart-data-grid';
  table.setAttribute('aria-label', '차트 데이터');
  table.append(head, body);
  const locate = (target: EventTarget | null) => {
    for (const [row, line] of cells.entries()) {
      const column = line.indexOf(target as HTMLInputElement);
      if (target && column >= 0) return { row, column };
    }
    return null;
  };
  table.addEventListener('keydown', (event) => {
    if (event.isComposing || event.keyCode === 229) return;
    if (event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    const from = step ? locate(event.target) : null;
    if (!from) return;
    for (let row = from.row + step; row >= 0 && row < cells.length; row += step) {
      const next = cells[row][from.column];
      if (!next || next.disabled) continue;
      event.preventDefault();
      next.focus();
      next.select();
      return;
    }
  });
  // Cells copied from a spreadsheet arrive as lines and tabs.
  table.addEventListener('paste', (event) => {
    const copied = event.clipboardData?.getData('text/plain').replace(/\r\n?/g, '\n') ?? '';
    const from = locate(event.target);
    if (!from || !/[\t\n]/.test(copied.replace(/\n$/, ''))) return;
    event.preventDefault();
    for (const [down, line] of copied.replace(/\n$/, '').split('\n').entries())
      for (const [across, value] of line.split('\t').entries()) {
        const input = cells[from.row + down]?.[from.column + across];
        if (input && !input.disabled) input.value = value.trim();
      }
  });
  return { element: table, fields };
}
