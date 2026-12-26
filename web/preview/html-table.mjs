import {
  ALIGNED,
  cssColor,
  elementCharacter,
  linesOfNodes,
  parseHtml,
  PLAIN,
  styleRules,
} from './styled-html.mjs';
import { pictureOf } from './html-picture.mjs';
import { CELL_BORDER_WIDTHS } from '../../js/cell-border-command.mjs';

/** Tables of copied HTML, as rows of cells with what a document can show of them. */
const SIDES = ['left', 'right', 'top', 'bottom'];
const UNITS = { px: 75, pt: 100, pc: 1200, in: 7200, cm: 7200 / 2.54, mm: 720 / 2.54 };
const MAX_CELLS = 4096;
const VERTICAL = { top: 'TOP', baseline: 'TOP', middle: 'CENTER', bottom: 'BOTTOM' };
const LINES = {
  solid: 'SOLID',
  double: 'DOUBLE_SLIM',
  dashed: 'DASH',
  dotted: 'DOT',
  hairline: 'SOLID',
  groove: 'SOLID',
  ridge: 'SOLID',
  inset: 'SOLID',
  outset: 'SOLID',
};

/** A length in HWPUNIT, `{ percent }`, or null. A number alone counts pixels. */
function cssLength(value) {
  const [, number, unit] = /^([\d.]+)\s*(px|pt|pc|in|cm|mm|%)?$/i.exec(value?.trim() ?? '') ?? [];
  const amount = parseFloat(number);
  if (!(amount > 0)) return null;
  if (unit === '%') return { percent: amount };
  return Math.round(amount * UNITS[unit?.toLowerCase() ?? 'px']);
}
const childrenOf = (node, ...names) =>
  [...node.children].filter((child) => names.includes(child.localName));
const holds = (node, name) =>
  [...node.children].some((child) => child.localName === name || holds(child, name));

/** The words of a border declaration in any order. */
function borderWords(value) {
  const words = value.toLowerCase().match(/rgba?\([^)]*\)|\S+/g) ?? [],
    edge = {};
  for (const word of words) {
    if (Object.hasOwn(LINES, word) || word === 'none' || word === 'hidden') edge.line = word;
    else if (/^(\d|\.)|^(thin|medium|thick)$/.test(word)) edge.width = word;
    else edge.color = word;
  }
  return edge;
}
const sidesOf = (value) => {
  const [top, right = top, bottom = top, left = right] = value.match(/rgba?\([^)]*\)|\S+/g) ?? [];
  return { top, right, bottom, left };
};
function edgesOf(css) {
  const edges = Object.fromEntries(SIDES.map((side) => [side, {}]));
  const set = (side, values) => Object.assign(edges[side], values);
  for (const [name, value] of Object.entries(css)) {
    const [, side, part] = /^border(?:-(left|right|top|bottom))?(?:-(style|width|color))?$/.exec(
      name,
    ) ?? [null];
    if (
      !name.startsWith('border') ||
      (side === undefined && part === undefined && name !== 'border')
    )
      continue;
    const key = { style: 'line', width: 'width', color: 'color' }[part];
    if (side)
      set(side, key ? { [key]: value.toLowerCase() } : { line: 'none', ...borderWords(value) });
    else if (!key) for (const each of SIDES) set(each, { line: 'none', ...borderWords(value) });
    else
      for (const [each, word] of Object.entries(sidesOf(value)))
        set(each, { [key]: word.toLowerCase() });
  }
  return edges;
}
/** A border that shows, in the widths of the documents, or null. */
function visibleEdge({ line, width = 'medium', color }) {
  const style = LINES[line];
  const own = { thin: 75, medium: 225, thick: 375 }[width] ?? cssLength(width);
  if (!style || !own || typeof own !== 'number') return null;
  const hundredths = (own * 2540) / 7200;
  const nearest = CELL_BORDER_WIDTHS.reduce((best, each) =>
    Math.abs(each - hundredths) < Math.abs(best - hundredths) ? each : best,
  );
  // The thinnest line of a screen is the usual one of a document. Paper is measured in millimeters.
  const exact = width.endsWith('mm');
  return { style, width: own <= 80 && !exact ? 12 : nearest, color: cssColor(color) ?? 0 };
}

const TEXT_OF = (line) => line.runs.map((run) => run.text).join('');
/** About how wide a text is, in HWPUNIT. */
function textWidth(line, size) {
  let width = 0;
  for (const { text, character } of line.runs) {
    const em = character?.size ?? size;
    for (const letter of text) width += letter.codePointAt(0) < 0x1100 ? em * 0.55 : em;
  }
  return width;
}

/** Null for a table that only lays out a page, and for one too large to be a table. */
function readTable(node, tableCss, outer, styleOf) {
  if (holds(node, 'table') || node.getAttribute('role') === 'presentation') return null;
  const rows = [
    ...childrenOf(node, 'thead').map((group) => [group, childrenOf(group, 'tr')]),
    ...[...node.children]
      .filter((child) => ['tr', 'tbody'].includes(child.localName))
      .map((child) =>
        child.localName === 'tr' ? [null, [child]] : [child, childrenOf(child, 'tr')],
      ),
    ...childrenOf(node, 'tfoot').map((group) => [group, childrenOf(group, 'tr')]),
  ].flatMap(([group, list]) =>
    list.filter((row) => styleOf(row).display !== 'none').map((row) => [group, row]),
  );
  const grid = rows.map(() => []),
    cells = [],
    heights = [];
  const plain = (css) => {
    const { background: _, 'background-color': __, 'mso-highlight': ___, ...rest } = css;
    return rest;
  };
  const back = (element, css) =>
    cssColor(css['background-color'] ?? css.background ?? css['mso-highlight']) ??
    cssColor(element.getAttribute('bgcolor'));
  const aligned = (element, css) =>
    // Spreadsheets name an alignment of their own in the style and the real one beside it.
    ALIGNED[(css['text-align'] ?? '').toLowerCase()] ??
    ALIGNED[(element.getAttribute('align') ?? '').toLowerCase()];
  const framed = Number(node.getAttribute('border')) > 0;
  const tableCharacter = elementCharacter('table', node, plain(tableCss), outer),
    tableFill = back(node, tableCss);
  for (const [top, [group, row]] of rows.entries()) {
    const groupCss = group ? styleOf(group) : {},
      css = styleOf(row);
    const inherited = group
      ? elementCharacter(group.localName, group, plain(groupCss), tableCharacter)
      : tableCharacter;
    const character = elementCharacter('tr', row, plain(css), inherited);
    const fill = back(row, css) ?? (group && back(group, groupCss)) ?? tableFill;
    const alignment = aligned(row, css) ?? (group && aligned(group, groupCss));
    heights[top] = cssLength(css.height ?? row.getAttribute('height'));
    let left = 0;
    for (const cell of childrenOf(row, 'td', 'th')) {
      const cellCss = styleOf(cell);
      if (cellCss.display === 'none') continue;
      while (grid[top][left] !== undefined) left++;
      const count = (name, most) => {
        const value = Number.parseInt(cell.getAttribute(name) ?? '1', 10);
        return name === 'rowspan' && value === 0 ? most : Math.min(Math.max(value || 1, 1), most);
      };
      let rowSpan = count('rowspan', rows.length - top);
      let columnSpan = count('colspan', 1000);
      for (let next = 1; next < columnSpan; next++)
        if (grid[top][left + next] !== undefined) columnSpan = next;
      for (let down = 1; down < rowSpan; down++)
        for (let across = 0; across < columnSpan; across++)
          if (grid[top + down][left + across] !== undefined) rowSpan = down;
      if (cells.length >= MAX_CELLS || left + columnSpan > MAX_CELLS) return null;
      for (let down = 0; down < rowSpan; down++)
        for (let across = 0; across < columnSpan; across++)
          grid[top + down][left + across] = cells.length;
      const own = elementCharacter(cell.localName, cell, plain(cellCss), character);
      const side =
        aligned(cell, cellCss) ?? alignment ?? (cell.localName === 'th' ? 'CENTER' : undefined);
      const lines = linesOfNodes([...cell.childNodes], styleOf, own, {
        alignment: side ?? 'JUSTIFY',
      });
      while (lines.length && !TEXT_OF(lines.at(-1)).trim()) lines.pop();
      const edges =
        framed && !Object.keys(cellCss).some((name) => name.startsWith('border'))
          ? edgesOf({ border: '1px solid' })
          : edgesOf(cellCss);
      cells.push({
        row: top,
        column: left,
        rowSpan,
        columnSpan,
        lines,
        vertical:
          VERTICAL[
            (
              cellCss['vertical-align'] ??
              cell.getAttribute('valign') ??
              css['vertical-align'] ??
              row.getAttribute('valign') ??
              ''
            ).toLowerCase()
          ] ?? 'CENTER',
        fill: back(cell, cellCss) ?? fill,
        edges: SIDES.map((name) => visibleEdge(edges[name])),
        width: cssLength(cellCss.width ?? cell.getAttribute('width')),
      });
      left += columnSpan;
    }
  }
  const columns = Math.max(0, ...grid.map((row) => row.length));
  if (!columns || rows.length * columns > MAX_CELLS || rows.length * columns === 1) return null;
  // Rows can end early.
  for (const [row, places] of grid.entries())
    for (let column = 0; column < columns; column++)
      if (places[column] === undefined) {
        places[column] = cells.length;
        cells.push({
          row,
          column,
          rowSpan: 1,
          columnSpan: 1,
          lines: [],
          fill: null,
          edges: [null, null, null, null],
          width: null,
        });
      }
  if (cells.length === 1) return null;
  const table = {
    rows: rows.length,
    columns,
    cells,
    heights: rows.map((_, row) => heights[row] ?? null),
  };
  shareEdges(table, grid);
  table.widths = columnWidths(node, table, styleOf);
  return table;
}

/** Cells side by side draw one line between them. The one that shows wins, then the wider. */
function shareEdges({ rows, columns, cells }, grid) {
  if (!cells.some((cell) => cell.edges.some(Boolean))) {
    for (const cell of cells) cell.edges = null;
    return;
  }
  const own = cells.map((cell) => cell.edges);
  const stronger = (a, b) => (!a || (b && b.width > a.width) ? b : a);
  for (const [index, cell] of cells.entries()) {
    const { row, column, rowSpan, columnSpan } = cell;
    const beside = [
      [row, column - 1, 1],
      [row, column + columnSpan, 0],
      [row - 1, column, 3],
      [row + rowSpan, column, 2],
    ];
    cell.edges = own[index].map((edge, side) => {
      const [y, x, facing] = beside[side];
      if (y < 0 || x < 0 || y >= rows || x >= columns) return edge;
      return stronger(edge, own[grid[y][x]][facing]);
    });
  }
}

/** What the HTML says about each column: a length, a part of the table, or null. */
function columnWidths(node, { columns, cells }, styleOf) {
  const widths = [];
  const columnsOf = [
    ...childrenOf(node, 'col'),
    ...childrenOf(node, 'colgroup').flatMap((group) => childrenOf(group, 'col')),
  ];
  for (const column of columnsOf) {
    const width = cssLength(styleOf(column).width ?? column.getAttribute('width'));
    const span = Math.min(Number.parseInt(column.getAttribute('span') ?? '1', 10) || 1, columns);
    for (let next = 0; next < span && widths.length < columns; next++) widths.push(width);
  }
  for (let column = 0; column < columns; column++)
    widths[column] ??=
      cells.find((cell) => cell.column === column && cell.columnSpan === 1 && cell.width)?.width ??
      null;
  return widths;
}

/** Room for the insets of a cell beside its text. */
const PADDING = 1200;
/** The widths of the columns in a place that is `room` wide, in HWPUNIT. */
export function fitColumns({ columns, cells, widths }, room, size) {
  const natural = Array.from({ length: columns }, () => PADDING);
  const need = (cell) => PADDING + Math.max(0, ...cell.lines.map((line) => textWidth(line, size)));
  for (const cell of cells)
    if (cell.columnSpan === 1) natural[cell.column] = Math.max(natural[cell.column], need(cell));
  for (const cell of cells)
    if (cell.columnSpan > 1) {
      const across = natural.slice(cell.column, cell.column + cell.columnSpan);
      const more = (need(cell) - across.reduce((sum, width) => sum + width, 0)) / cell.columnSpan;
      if (more > 0)
        for (let next = 0; next < cell.columnSpan; next++) natural[cell.column + next] += more;
    }
  const known = widths.map((width) =>
    typeof width === 'number' ? width : width ? (room * width.percent) / 100 : null,
  );
  const sum = (list) => list.reduce((total, width) => total + (width ?? 0), 0);
  const left = Math.max(
    room - sum(known),
    (room * known.filter((width) => width === null).length) / columns / 2,
  );
  // Long columns share what the short ones leave.
  const open = natural.filter((_, index) => known[index] === null).sort((a, b) => a - b);
  let most = Infinity,
    rest = left;
  for (const [index, width] of open.entries()) {
    const share = rest / (open.length - index);
    if (width > share) {
      most = share;
      break;
    }
    rest -= width;
  }
  const wanted = known.map((width, index) => width ?? Math.min(natural[index], most));
  const scale = Math.min(1, room / sum(wanted));
  return wanted.map((width) => Math.max(600, Math.round(width * scale)));
}

/**
 * Lines, tables and pictures of HTML in their order: `{ lines }`, `{ table }` and `{ picture }`.
 * Null when there are only lines.
 */
export function blocksFromHtml(html, Parser = globalThis.DOMParser) {
  if (typeof html !== 'string' || typeof Parser !== 'function') return null;
  if (!/<table[\s>]|<img[^>]+data:image/i.test(html)) return null;
  const document = parseHtml(html, Parser);
  if (!document) return null;
  const styleOf = styleRules(document);
  const lines = linesOfNodes([document.body], styleOf, PLAIN, {}, (node, css, character) => {
    if (node.localName === 'img') {
      const picture = pictureOf(node, css, cssLength);
      return picture && { picture };
    }
    const table = readTable(node, css, character, styleOf);
    return table && { table };
  });
  while (lines.at(-1)?.runs?.length === 0) lines.pop();
  if (!lines.some((line) => !line.runs)) return null;
  const blocks = [];
  for (const line of lines)
    if (!line.runs) blocks.push(line);
    else if (blocks.at(-1)?.lines) blocks.at(-1).lines.push(line);
    else blocks.push({ lines: [line] });
  return blocks;
}
