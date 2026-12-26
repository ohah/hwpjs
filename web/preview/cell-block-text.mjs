// Text of a block of table cells: what a copy takes, what Delete removes and where a paste goes.
import { selectionLines } from './styled-clipboard.mjs';
import { linesToHtml } from './styled-html.mjs';
import { tableBorderPaintIndex } from './table-border-plan.mjs';
import { sourceTextChange } from './text-offsets.mjs';

const OBJECT = '\ufffc';
const span = (cell) => [cell.rowSpan ?? 1, cell.columnSpan ?? 1];

const cellRows = (content, table, cell) => {
  const wanted = new Set(cell.paragraphs);
  return content.paragraphs.filter(
    (row) => row.section === table.section && wanted.has(row.paragraph),
  );
};
export const cellText = (content, table, cell) =>
  cellRows(content, table, cell)
    .map((row) => row.text.replaceAll(OBJECT, ''))
    .join('\n');

/** The texts of the block by row and column. A place under a merged cell is empty. */
export function cellBlockMatrix(content, table, cells) {
  const top = Math.min(...cells.map((cell) => cell.row)),
    left = Math.min(...cells.map((cell) => cell.column)),
    bottom = Math.max(...cells.map((cell) => cell.row + span(cell)[0])),
    right = Math.max(...cells.map((cell) => cell.column + span(cell)[1]));
  const matrix = Array.from({ length: bottom - top }, () => Array(right - left).fill(''));
  for (const cell of cells)
    matrix[cell.row - top][cell.column - left] = cellText(content, table, cell);
  return matrix;
}

/** One line for each row, as a spreadsheet reads it. */
export const tabbedText = (matrix) =>
  matrix.map((row) => row.map((text) => text.replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');

const escaped = (text) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('\n', '<br>');

const CSS_LINES = {
  SOLID: 'solid',
  DASH: 'dashed',
  LONG_DASH: 'dashed',
  DASH_DOT: 'dashed',
  DASH_DOT_DOT: 'dashed',
  DOT: 'dotted',
  CIRCLE: 'dotted',
};
/** The lines around a cell and its color. A pixel is a 96th of an inch. */
function lookCss(plan) {
  if (plan?.state !== 'strokes' && plan?.state !== 'none') return [];
  const lines = ['left', 'right', 'top', 'bottom'].map((side, edge) => {
    const own = plan.strokes?.find((stroke) => stroke.edge === edge);
    if (!own) return `border-${side}:none`;
    const { width, color, line = 'SOLID' } = own;
    return `border-${side}:${Math.round((width * 2540) / 96) / 100}mm ${CSS_LINES[line] ?? 'double'} ${color}`;
  });
  const { fill } = plan;
  // A gradation goes on as its first color.
  const color = fill?.state === 'solid' ? fill.color : fill?.stops?.[0]?.color;
  return [...lines, ...(/^#[0-9a-f]{6}$/i.test(color ?? '') ? [`background-color:${color}`] : [])];
}

/** The room of a cell and where its text stands. A point is 100 HWPUNIT. */
function cellStyle({ width, sourceVerticalAlignment }, look) {
  const css = [
    ...lookCss(look),
    width > 0 && `width:${width / 100}pt`,
    ['vertical-align:top', 'vertical-align:middle', 'vertical-align:bottom'][
      sourceVerticalAlignment
    ],
  ].filter(Boolean);
  return css.length ? ` style="${css.join(';')}"` : '';
}

/** A reader takes the height of a row from the row itself. */
function rowStyle(cells, row) {
  const height = Math.max(
    0,
    ...cells
      .filter((cell) => cell.row === row && span(cell)[0] === 1)
      .map((cell) => cell.height ?? 0),
  );
  return height ? ` style="height:${height / 100}pt"` : '';
}

/** The text of a cell with its look, or as it is where the look is not known. */
function cellHtml(content, table, cell) {
  const rows = cellRows(content, table, cell);
  const lines =
    content.characterShapes &&
    selectionLines(
      content,
      rows.map(({ section, paragraph, text }) => ({
        section,
        paragraph,
        startUnit: 0,
        endUnit: text.length,
      })),
    );
  return lines?.some((line) => line.runs.length)
    ? // The mark would make a paste take the text alone.
      linesToHtml(lines).replace(' data-hwpjs', '')
    : escaped(cellText(content, table, cell));
}

export function cellBlockHtml(content, table, cells) {
  const rows = new Map();
  const looks =
    content.tableBorderSources || content.hwp5BorderFillSources
      ? tableBorderPaintIndex(content).cells
      : null;
  const lookOf = ({ listNode }) => looks?.get(`${table.section}:${table.tableNode}:${listNode}`);
  for (const cell of [...cells].sort((a, b) => a.row - b.row || a.column - b.column)) {
    const [down, across] = span(cell);
    rows.set(
      cell.row,
      (rows.get(cell.row) ?? '') +
        `<td${down > 1 ? ` rowspan="${down}"` : ''}${across > 1 ? ` colspan="${across}"` : ''}${cellStyle(cell, lookOf(cell))}>` +
        `${cellHtml(content, table, cell)}</td>`,
    );
  }
  return `<table>${[...rows].map(([row, html]) => `<tr${rowStyle(cells, row)}>${html}</tr>`).join('')}</table>`;
}

/** Cells of tab-separated text. A field in quotation marks can hold tabs and line breaks. */
export function parseTabbedText(text) {
  const rows = [['']];
  let at = 0;
  const source = text.replace(/\r\n?/g, '\n').replace(/\n$/, '');
  while (at < source.length) {
    const row = rows.at(-1);
    if (source[at] === '"' && row.at(-1) === '') {
      const field = /^"((?:[^"]|"")*)"(?=[\t\n]|$)/.exec(source.slice(at));
      if (field) {
        row[row.length - 1] = field[1].replaceAll('""', '"');
        at += field[0].length;
        continue;
      }
    }
    if (source[at] === '\t') row.push('');
    else if (source[at] === '\n') rows.push(['']);
    else row[row.length - 1] += source[at];
    at++;
  }
  return rows;
}

/** Pictures and tables in a cell have no text and stay. */
const textRuns = (text) =>
  [...text.matchAll(/[^\ufffc]+/g)].map((run) => [run.index, run.index + run[0].length]);
const cellEdits = (content, table, cell, value) =>
  cellRows(content, table, cell).flatMap((row, index) => {
    const text = index === 0 ? value : '';
    const runs = textRuns(row.text);
    if (!runs.length && text) runs.push([0, 0]);
    return runs.map(([startUnit, endUnit], run) => ({
      section: row.section,
      paragraph: row.paragraph,
      startUnit,
      endUnit,
      text: run === 0 ? text : '',
    }));
  });

/** What puts one text into one cell. */
export const cellTextEdits = cellEdits;

/** The whole text of each paragraph in the cells. */
export const cellRanges = (content, table, cells) =>
  cells.flatMap((cell) =>
    cellRows(content, table, cell).map(({ section, paragraph, text }) => ({
      section,
      paragraph,
      startUnit: 0,
      endUnit: text.length,
    })),
  );

/** The same ranges as the engine names them. Letters are asked for only where there are any. */
export function cellSelectors(content, ranges, letters) {
  const rows = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row.sourceOffsets]),
  );
  const written = letters && ranges.some((range) => range.endUnit > range.startUnit);
  return ranges.flatMap(({ section, paragraph, startUnit, endUnit }) => {
    if (!written) return [{ kind: 'original-paragraph', section, paragraph }];
    if (startUnit === endUnit) return [];
    const offsets = content.format === 'hwp5' ? rows.get(`${section}:${paragraph}`) : undefined;
    const range = sourceTextChange({ startUnit, endUnit }, offsets);
    return [
      {
        kind: 'original-paragraph',
        section,
        paragraph,
        ranges: [{ startUnit: range.startUnit, endUnit: range.endUnit }],
      },
    ];
  });
}

/** The paragraphs of a cell that can become one. Pictures and tables keep theirs. */
const joinedCells = (content, table, cells) =>
  cells.flatMap((cell) => {
    const rows = cellRows(content, table, cell);
    if (rows.length < 2 || rows.some((row) => row.text.includes(OBJECT))) return [];
    const [first] = rows,
      last = rows.at(-1);
    return last.paragraph - first.paragraph === rows.length - 1
      ? [{ section: first.section, first: first.paragraph, last: last.paragraph }]
      : [];
  });

/** What empties the cells, and whether something in them has no text and stays. */
export function clearedCells(content, table, cells) {
  return {
    joined: joinedCells(content, table, cells),
    edits: cells.flatMap((cell) => cellEdits(content, table, cell, '')),
    objects: cells.some((cell) =>
      cellRows(content, table, cell).some((row) => row.text.includes(OBJECT)),
    ),
  };
}

/**
 * What puts the texts into the cells from the first one of the block on. One text fills every
 * cell of the block. Texts that find no cell of their own are left out.
 */
export function filledCells(content, table, cells, matrix) {
  if (matrix.length === 1 && matrix[0].length === 1 && cells.length > 1)
    return {
      edits: cells.flatMap((cell) => cellEdits(content, table, cell, matrix[0][0])),
      left: 0,
    };
  const top = Math.min(...cells.map((cell) => cell.row)),
    column = Math.min(...cells.map((cell) => cell.column));
  const edits = [];
  let left = 0;
  matrix.forEach((texts, down) =>
    texts.forEach((text, across) => {
      const cell = table.cells.find(
        (next) => next.row === top + down && next.column === column + across,
      );
      if (cell) edits.push(...cellEdits(content, table, cell, text));
      else if (text) left++;
    }),
  );
  return { edits, left };
}
