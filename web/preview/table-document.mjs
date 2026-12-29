import { createExperimentalHwp5Editor } from '../../js/hwp5-editor.mjs';
import { createNewDocumentBytes } from '../../js/new-document.mjs';
import { queryAtomicFormatting } from './atomic-formatting-command.mjs';
import { hwp5TableCreationRequest } from './hwp5-table-creation-command.mjs';
import { hwpxTableDocument } from './table-document-hwpx.mjs';

/**
 * Lines and tables from outside as a small document of its own, which goes into the open one as a
 * copied object or an inserted document does. So the document sees one edit, however many cells
 * there are.
 */
const EDGES = [1, 2, 4, 8];
const ROW_HEIGHT = 1800;
/** As many paragraphs as fit into one request of the engine. */
const FORMAT_BATCH = 200;
/** The settings of the section stand in front of the first text. */
const LEAD = 16;
/** Left, right, top and bottom, as a new table of Hangul has them. */
const INSETS = [510, 510, 141, 141];
/** The bits of a cell that say where its text stands. */
const VERTICAL = { TOP: 0, CENTER: 1 << 5, BOTTOM: 2 << 5 };
const lineText = (line) => line.runs.map((run) => run.text).join('');
const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/** What a run or a line says beyond the text around it. */
const beyond = (look, base) =>
  Object.fromEntries(Object.entries(look ?? {}).filter(([key, value]) => !same(value, base[key])));

function lookOf(lines, base) {
  const units = (text) => text.length + 7 * (text.split('\t').length - 1);
  const runs = [];
  let at = 0;
  for (const line of lines)
    for (const { text, character } of line.runs) {
      const startUnit = at;
      at += units(text);
      const own = beyond(character, base.character);
      if (at > startUnit && Object.keys(own).length)
        runs.push({ startUnit, endUnit: at, patch: { character: own } });
    }
  const shapes = lines.map((line) => {
    const own = beyond(line.shape?.look, base.paragraph);
    return Object.keys(own).length
      ? { id: base.paragraphId, patch: { paragraph: own } }
      : { id: base.paragraphId };
  });
  const shaped = shapes.some((shape) => shape.patch);
  return { runs, lines: shaped ? shapes : [] };
}

/**
 * The document of `blocks`, each `{ lines }` or `{ table }`, whose text looks like `base` where it
 * says nothing else. With one table alone, `object` names its place as a copied object has it.
 */
export async function composeTableDocument(module, format, { blocks, base }) {
  const tables = blocks.map((block) =>
    block.table
      ? {
          table: {
            ...block.table,
            heights: block.table.heights.map((height) => Math.max(ROW_HEIGHT, height ?? 0)),
          },
        }
      : block,
  );
  const template = await createNewDocumentBytes(module, format);
  return format === 'hwpx'
    ? hwpxTableDocument(template, { blocks: tables, base })
    : hwp5TableDocument(module, template, { blocks: tables, base });
}

/** The commands of the editor write the records of a HWP document. */
async function hwp5TableDocument(module, template, { blocks, base }) {
  const editor = await createExperimentalHwp5Editor(module, template);
  try {
    // Some table edits only run where they can be undone.
    editor.enableHistoryDefault();
    const replace = (startUnit, endUnit, lines, look) =>
      editor.replaceStyledRanges({
        ranges: [{ section: 0, paragraph: 0, startUnit, endUnit }],
        text: lines.map(lineText).join('\n'),
        look,
      });
    // Every text that follows starts from the look around the caret.
    replace(LEAD, LEAD, [{ runs: [{ text: 'x' }] }], {
      runs: [{ startUnit: 0, endUnit: 1, patch: { character: base.character } }],
      lines: [{ id: 0, patch: { paragraph: base.paragraph } }],
    });
    const { character, paragraph, style, border_fill } = editor.tableCreationResources();
    const around = { ...base, paragraphId: paragraph.at(-1) };
    const lines = blocks.flatMap((block) => block.lines ?? [{ runs: [] }]);
    replace(LEAD, LEAD + 1, lines, lookOf(lines, around));

    let line = lines.length;
    for (const { table, picture, lines: text } of blocks.toReversed()) {
      line -= text?.length ?? 1;
      if (picture) {
        const { bytes: imageBytes, width, height } = picture;
        const [reference] = editor.currentReferences(0, { first: line, count: 1 }).references;
        done(editor.insertImage({ reference, start: line ? 0 : LEAD, imageBytes, width, height }));
      }
      if (table)
        insertTable(editor, table, line, around, {
          paragraph: around.paragraphId,
          character: character.at(-1),
          style: style[0],
          border_fill: border_fill[0],
        });
    }
    if (blocks.length > 1) return { bytes: editor.save({ allowStaleLayout: true }).bytes };
    const [reference] = editor.currentReferences(0, { count: 1 }).references;
    return editor.copyObject({ reference, start: LEAD });
  } finally {
    editor.close();
  }
}

/** Sets the looks of many paragraphs, those that are alike in one step. */
function formatLines(editor, lines, base) {
  const groups = new Map();
  const add = (patch, paragraph, range) => {
    const key = JSON.stringify(patch);
    if (!groups.has(key)) groups.set(key, { patch, places: new Map() });
    const { places } = groups.get(key);
    places.set(paragraph, [...(places.get(paragraph) ?? []), ...(range ? [range] : [])]);
  };
  for (const { paragraph, line } of lines) {
    const look = lookOf([line], base);
    for (const { startUnit, endUnit, patch } of look.runs)
      add(patch, paragraph, { startUnit, endUnit });
    if (look.lines[0]?.patch) add(look.lines[0].patch, paragraph);
  }
  for (const { patch, places } of groups.values()) {
    const selectors = [...places].map(([paragraph, ranges]) => ({
      kind: 'original-paragraph',
      section: 0,
      paragraph,
      ...(ranges.length && { ranges }),
    }));
    for (let at = 0; at < selectors.length; at += FORMAT_BATCH) {
      const { binding, targets } = queryAtomicFormatting(editor, 'hwp5', {
        selectors: selectors.slice(at, at + FORMAT_BATCH),
        fields: [],
      });
      done(editor.applyFormattingPatch({ schemaVersion: 1, binding, targets, patch }));
    }
  }
}
const done = ({ application, error }) => {
  if (application !== 'applied') throw Error(error ?? 'TablePasteFailed');
};

function insertTable(editor, table, paragraph, around, resources) {
  const { rows, columns, widths, heights } = table;
  const texts = Array.from({ length: rows }, () => Array(columns).fill('')),
    long = [];
  for (const { row, column, lines } of table.cells) {
    const text = lines.map(lineText);
    if (text.length < 2 && !text[0]?.includes('\t')) texts[row][column] = text.join('');
    else long.push([row * columns + column, text]);
  }
  const request = hwp5TableCreationRequest({
    section: 0,
    paragraph,
    unit: paragraph ? 0 : LEAD,
    options: {
      rows,
      columns,
      width: widths.reduce((sum, width) => sum + width, 0),
      rowHeight: ROW_HEIGHT,
      resources,
      defaultGrid: true,
    },
  });
  const { vertical } = table.cells[0];
  Object.assign(request.options.table, { margins: INSETS });
  Object.assign(request.options.cell, {
    margins: INSETS,
    attributes: VERTICAL[vertical ?? 'CENTER'],
  });
  const placed = editor.insertSourceTable({ ...request, cell_texts: texts });
  // Each cell has one paragraph, in their order. From the last one the others keep their numbers.
  for (const [index, text] of long.toSorted(([a], [b]) => b - a))
    editor.replaceParagraphRanges({
      ranges: [{ section: 0, paragraph: placed.paragraph + index, startUnit: 0, endUnit: 0 }],
      text: text.join('\n'),
    });
  const looks = [];
  let next = placed.paragraph,
    seen = 0;
  for (const { row, column, lines } of table.cells.toSorted(
    (a, b) => a.row - b.row || a.column - b.column,
  )) {
    const index = row * columns + column;
    next += index - seen;
    for (const [at, line] of lines.entries()) looks.push({ paragraph: next + at, line });
    next += Math.max(1, lines.length);
    seen = index + 1;
  }
  formatLines(editor, looks, around);

  // A merge rewrites the section. Empty paragraphs before this table can
  // lose a text record, so resolve its current node from the first cell.
  // No operation here inserts or removes a paragraph before that cell.
  const currentTable = () => {
    const bindings = editor.tableBindings(0);
    const first = bindings.find((cell) => cell.paragraph === placed.paragraph);
    if (
      !first ||
      first.row !== 0 ||
      first.column !== 0 ||
      first.rows !== rows ||
      first.columns !== columns
    )
      throw Error('InvalidSourceTableTarget');
    return { bindings, tableNode: first.tableNode };
  };
  for (const { row, column, rowSpan, columnSpan } of table.cells) {
    if (rowSpan * columnSpan === 1) continue;
    done(
      editor.mergeSourceTableCells({
        binding: editor.sourceTableCellMergeBinding(),
        section: 0,
        tableNode: currentTable().tableNode,
        expectedRows: rows,
        expectedColumns: columns,
        top: row,
        left: column,
        bottom: row + rowSpan,
        right: column + columnSpan,
      }),
    );
  }
  const own = new Map(table.cells.map((cell) => [`${cell.row}:${cell.column}`, cell]));
  // A binding stands for each paragraph of a cell. Size and style each cell once.
  const { bindings, tableNode } = currentTable();
  const ownCells = new Map(
    bindings.filter((cell) => cell.tableNode === tableNode).map((cell) => [cell.listNode, cell]),
  );
  const cells = [...ownCells.values()].map((cell) => ({
    ...cell,
    own: own.get(`${cell.row}:${cell.column}`),
  }));
  const across = (list, from, count) =>
    list.slice(from, from + count).reduce((sum, value) => sum + value, 0);
  editor.setCellSizes(
    cells.map(({ listNode, row, column, rowSpan, columnSpan }) => ({
      section: 0,
      listNode,
      width: across(widths, column, columnSpan),
      height: across(heights, row, rowSpan),
    })),
  );
  const at = ({ listNode }) => ({ section: 0, tableNode, listNode });
  const fills = cells
    .filter(({ own }) => Number.isInteger(own?.fill) && own.fill !== 0xffffff)
    .map((cell) => ({ ...at(cell), fill: { kind: 'solid', color: cell.own.fill } }));
  // One request takes one kind of line for each cell.
  const rounds = [[], [], [], []];
  for (const cell of cells) {
    if (!cell.own?.edges) continue;
    const kinds = [];
    for (const [side, edge] of cell.own.edges.entries()) {
      const line = edge ?? { style: 'NONE' };
      const kind = kinds.find((each) => same(each.line, line));
      if (kind) kind.edges |= EDGES[side];
      else kinds.push({ line, edges: EDGES[side] });
    }
    for (const [round, { line, edges }] of kinds.entries())
      rounds[round].push({ ...at(cell), edges, ...line });
  }
  for (const [round, borders] of rounds.entries())
    if (borders.length || (round === 0 && fills.length))
      editor.setCellStyles({ borders, fills: round === 0 ? fills : [] });
}
