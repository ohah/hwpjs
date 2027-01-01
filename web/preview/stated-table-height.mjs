import { createCharacterFontLookup } from './character-font-display.mjs';
import { createTriangleAmountLookup, yoonGothicCell } from './measured-font-width.mjs';
import { paragraphCharacterRange } from './projection-measure-memo.mjs';

const at = (section, number) => `${section}:${number}`;
const UNIT = 96 / 7200;
/** Two lengths of the file, rounded, can differ by this much and still be the same. */
const SAME = 0.8;
const TIGHTER = Array.from({ length: 12 }, (_, step) => 0.99 - step / 100);
const WIDER = Array.from({ length: 10 }, (_, step) => 1.01 + step / 100);
const MOST_LINES = 3000;
/**
 * A table that may go on over pages and is higher than the file says by more than this share of it
 * has only its first part on record. The five tables whose text is a little wide miss by less than a
 * twelfth, and the one that went on over pages by a sixth.
 */
const MOST_NARROWED = 0.1;
// For an inline table with cell breaks the new lines can instead
// belong to narrow numeric cells. Do not shrink them back onto one line.
const goesOnOverPages = ({ pagination, sourceGeometry }) => {
  const inline = sourceGeometry?.geometry?.treat_as_character;
  if (inline === true) return pagination?.page_break === 'cell';
  return inline === false && ['cell', 'table'].includes(pagination?.page_break);
};

const openings = new WeakMap(),
  known = new WeakMap(),
  held = new WeakMap(),
  pending = new WeakMap(),
  answers = new Map();

function hash(text) {
  let one = 0xdeadbeef,
    two = 0x41c6ce57;
  for (let index = 0; index < text.length; index++) {
    const code = text.charCodeAt(index);
    one = Math.imul(one ^ code, 2654435761);
    two = Math.imul(two ^ code, 1597334677);
  }
  one = Math.imul(one ^ (one >>> 16), 2246822507) ^ Math.imul(two ^ (two >>> 13), 3266489909);
  two = Math.imul(two ^ (two >>> 16), 2246822507) ^ Math.imul(one ^ (one >>> 13), 3266489909);
  return 4294967296 * (2097151 & two) + (one >>> 0);
}

/** What decides how high a table is, as one number. */
function describer(content) {
  const rows = new Map(
      (content.paragraphs ?? []).map((row) => [at(row.section, row.paragraph), row]),
    ),
    heights = new Map((content.characterShapes ?? []).map((shape) => [shape.id, shape.height])),
    objects = new Map(),
    nested = new Map();
  for (const key of ['pictures', 'drawings', 'equations', 'charts', 'oles', 'containers'])
    for (const item of content[key] ?? []) {
      const { section, hostParagraph, paragraph } = item,
        geometry = item.geometry ?? item.source?.geometry,
        place = at(section, hostParagraph ?? paragraph);
      objects.set(
        place,
        `${objects.get(place) ?? ''}${key} ${geometry?.width} ${geometry?.height};`,
      );
    }
  for (const table of content.tables ?? []) {
    if (table.parentTableNode == null) continue;
    const place = at(table.section, table.hostParagraph);
    nested.set(place, [...(nested.get(place) ?? []), table]);
  }
  const describe = (table, depth = 0) => {
    // HWP5 extensions may acquire geometry later in the preview. Use
    // their source dimensions only to recognize an unchanged table.
    const raw = table.layoutSource;
    const geometry = table.sourceGeometry?.geometry ?? raw;
    const margin =
      table.sourceGeometry?.in_margin ?? table.sourceGeometry?.inner_margin ?? raw?.inner_margins;
    const text = [JSON.stringify([geometry?.width, geometry?.height, margin])];
    for (const cell of table.cells ?? []) {
      const { row, column, rowSpan, columnSpan, width, height, sourceMargin } = cell;
      text.push([row, column, rowSpan, columnSpan, width, height, sourceMargin?.margin].join());
      for (const number of cell.paragraphs ?? []) {
        const place = at(table.section, number),
          paragraph = rows.get(place);
        text.push(
          paragraph?.text ?? '',
          `${paragraph?.paraShapeId} ${(paragraph?.characterRanges ?? [])
            .map(({ start, charShapeId }) => `${start} ${heights.get(charShapeId)}`)
            .join()} ${objects.get(place) ?? ''}`,
        );
        if (depth < 8)
          for (const inside of nested.get(place) ?? [])
            text.push(String(describe(inside, depth + 1)));
      }
    }
    return hash(text.join('\u0001'));
  };
  return describe;
}

const whole = (content) =>
  content?.paragraphs && !content.window && !content.limited && !content.viewKind;

/**
 * Keeps the tables that the document had when it was opened, each as one number. A table with text
 * that has no lines in the file was changed after Hangul gave it its height, so it is left out.
 */
export function withOpenedTables(editor, content) {
  if (!whole(content) || !content.tables?.length) return content;
  let opened = editor && openings.get(editor);
  if (!opened) {
    const describe = describer(content),
      changed = new Set(
        (content.paragraphFlows ?? content.currentParagraphFlows ?? [])
          .filter((flow) => flow.stored_lines === false)
          .map((flow) => at(flow.section, flow.paragraph)),
      ),
      parents = new Map(content.tables.map((table) => [at(table.section, table.tableNode), table])),
      left = new Set();
    for (const table of changed.size ? content.tables : [])
      if (
        table.cells.some((cell) =>
          cell.paragraphs.some((one) => changed.has(at(table.section, one))),
        )
      )
        // The tables around it are as high as it makes them.
        for (let one = table; one; one = parents.get(at(one.section, one.parentTableNode)))
          left.add(one);
    opened = content.tables.filter((table) => !left.has(table)).map((table) => describe(table));
    if (editor) openings.set(editor, opened);
  }
  content.openedTables = opened;
  return content;
}

/**
 * The file has the height that Hangul gave to each table. This host measures some letters a little
 * wider or narrower, and a cell gets a line more or less. A table that nobody edited since then
 * brings its height along, and the cells look for the lines that make it.
 */
export function withStatedTables(content) {
  const { openedTables: opened, tables } = content;
  if (!opened || !whole(content) || !tables?.length) return content;
  let numbers = known.get(opened);
  if (!numbers) known.set(opened, (numbers = new Set(opened)));
  let describe = null;
  const number = (table) => (describe ??= describer(content))(table);
  return {
    ...content,
    tables: tables.map((table) => {
      if (table.generated) return table;
      const height = table.sourceGeometry?.geometry?.height;
      const unchanged = (current) => {
        const value = number(current);
        return numbers.has(value) ? value : null;
      };
      if (!(height > 0)) {
        if (!table.layoutSource || table.sourceGeometry) return table;
        // Wait for the preview to verify the extension. Never put a
        // callback on the raw table or on the Worker message.
        const copy = { ...table };
        pending.set(copy, unchanged);
        return copy;
      }
      let own = held.get(table);
      if (!own) {
        const stated = { height: height * UNIT, number: null };
        held.set(table, (own = { ...table, stated }));
      }
      own.stated.number = () => unchanged(table);
      return own;
    }),
  };
}

/** Only a renderer copy awaiting projection has a stored height to apply. */
export function withProjectedHeight(source, projected) {
  const unchanged = pending.get(source);
  const height = projected.sourceGeometry?.geometry?.height;
  if (!unchanged || !(height > 0) || projected.generated) return projected;
  return {
    ...projected,
    stated: { height: height * UNIT, number: () => unchanged(projected) },
  };
}

/** The height that the file has for a table which is still as it was opened. */
export const statedHeight = ({ stated }) => (stated?.number?.() == null ? null : stated.height);

/**
 * Of a table that goes on over pages the file has the height of the first part alone. Where that
 * part ends below the top of the rows, or null for a table that is no higher than it says.
 */
export function statedFirstPart(table, measured, above = 0) {
  const { stated } = table;
  if (!stated || !measured?.grid?.rows) return null;
  const end = stated.height - above,
    total = measured.grid.rows.reduce((sum, height) => sum + height, 0);
  return end > SAME && end < total - SAME && stated.number?.() != null ? end : null;
}

// A merged label beside a tall inline object, or above floating pictures,
// can wrap onto one more line than the stored table height allows.
// Preserve that label without blocking adjustments in unrelated cells.
function mergedLabel(table, flows) {
  if (
    table.parentTableNode != null ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    table.pagination?.page_break !== 'cell' ||
    !(table.rows > 1 && table.columns > 1)
  )
    return null;
  const first = table.cells.find((cell) => cell.row === 0 && cell.column === 0);
  if (!first) return null;
  const left = first.rowSpan === table.rows && first.columnSpan === 1;
  const top = first.columnSpan === table.columns && first.rowSpan === 1;
  if (!left && !top) return null;
  const lines = flows.get(first.listNode)?.rows;
  if (
    !lines?.some((row) => row.kind === 'text' && row.text?.trim() && !row.text.includes('\ufffc'))
  )
    return null;
  for (const cell of table.cells) {
    const flow = flows.get(cell.listNode);
    if (
      left &&
      cell.column > 0 &&
      flow?.rows.some(
        (row) =>
          row.kind === 'text' &&
          row.text === '\ufffc' &&
          row.spacingBasisHeight > 0 &&
          row.textHeight > row.spacingBasisHeight,
      )
    )
      return first.listNode;
    if (top && cell.row > 0 && flow?.flowPictures?.length) return first.listNode;
  }
  return null;
}

const scaled = (measure, factor, trial, singleInline) => {
  // A printed number can be just wider than its column. A sign, decimal
  // point or thousands separator does not make it safe to squeeze.
  let lastText, numeric, unitLabel;
  const triangleAmount = createTriangleAmountLookup();
  return (text, paragraph, unit, kind) => {
    const size = measure(text, paragraph, unit, kind);
    // A saved extra line can be stale. Widening even by 1% would force a
    // different break in a cell whose printed advances already fit.
    if (factor > 1 && kind === 'text' && size?.preventWidening === true) trial.fixedWidth = true;
    // Keep measured Latin letters, asterisks and list marks at their printed width.
    if (factor < 1 && kind === 'text' && size?.fitGlyph === true && /^[a-zA-Z∙*]$/.test(text))
      trial.fixedWidth = true;
    if (factor < 1 && paragraph?.text && kind === 'text') {
      if (lastText !== paragraph.text) {
        lastText = paragraph.text;
        // A number with a unit and qualifier can wrap in a narrow column.
        // Ordinary prose in a large cell still follows the stored height.
        unitLabel = /^[0-9]+[가-힣]+ +[가-힣]+$/.test(lastText);
        numeric =
          /^ *\([0-9]+(?:\.[0-9]+)?\) *$/.test(lastText) ||
          /^[+-]?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]+)?$/.test(lastText);
      }
      if ((singleInline || unitLabel) && size?.fitGlyph === true && /^[가-힣]$/.test(text))
        trial.fixedWidth = true;
      if (numeric || triangleAmount(paragraph)) return size;
    }
    if (kind !== 'text' || !text || text === '\ufffc' || text === '\t') return size;
    if (typeof size === 'number') return size * factor;
    return {
      ...size,
      width: size.width * factor,
      ...(size.advance !== undefined && { advance: size.advance * factor }),
    };
  };
};

/**
 * `flows` by list node, the height with them, `total` for the height after a change, and `again` to lay the text
 * of a cell with another measure. Changes the flows and tells so when the stated height comes out.
 */
export function settleStatedHeight(table, flows, before, total, measure, again, inlinePaper) {
  const { stated } = table;
  if (!stated) return false;
  const missing = stated.height - before;
  if (Math.abs(missing) <= SAME) return false;
  // An inline table following another item in a body paragraph may have
  // to move to the next page as a unit. Shrinking even one newly wrapped
  // line here can pull it back onto the page of the preceding item.
  if (
    missing < 0 &&
    table.parentTableNode == null &&
    Number.isSafeInteger(table.anchorUnit) &&
    table.anchorUnit > 0 &&
    table.sourceGeometry?.geometry?.treat_as_character === true &&
    table.pagination?.page_break === 'cell'
  )
    return false;
  if (goesOnOverPages(table) && -missing > before * MOST_NARROWED)
    return fitFallbackCell(table, flows, before, total, measure, again, inlinePaper);
  let lines = 0;
  for (const flow of flows.values()) lines += flow.rows.length;
  if (lines > MOST_LINES) return false;
  const number = stated.number?.();
  if (number == null) return false;
  const label = missing < 0 ? mergedLabel(table, flows) : null;
  const singleInline =
    table.parentTableNode == null &&
    table.rows === 1 &&
    table.columns === 1 &&
    table.sourceGeometry?.geometry?.treat_as_character === true;
  const key = `${number} ${Math.round(before * 10)} ${label !== null} ${singleInline}`,
    settled = () => Math.abs(stated.height - total()) <= SAME;
  const change = (listNode, factor) => {
    if (label !== null && label === listNode) return null;
    const trial = { fixedWidth: false };
    const flow = again(listNode, scaled(measure, factor, trial, singleInline));
    if (trial.fixedWidth) return null;
    return flow && Math.abs(flow.height - flows.get(listNode).height) > SAME ? flow : null;
  };
  const answer = answers.get(key);
  if (answer) {
    const old = new Map(flows);
    for (const [place, factor] of answer) {
      const listNode = table.cells[place]?.listNode,
        flow = listNode === undefined ? null : change(listNode, factor);
      if (flow) flows.set(listNode, flow);
    }
    if (settled()) return true;
    for (const [listNode, flow] of old) flows.set(listNode, flow);
    if (!answer.length) return false;
  }
  const old = new Map(flows),
    chosen = [],
    done = new Set();
  // Most tables that miss by far go on over pages. All cells at once tell that first.
  const most = (missing < 0 ? TIGHTER : WIDER).at(-1);
  for (const { listNode } of table.cells) {
    const flow = change(listNode, most);
    if (flow) flows.set(listNode, flow);
  }
  const reached = stated.height - total();
  for (const [listNode, flow] of old) flows.set(listNode, flow);
  if (Math.abs(reached) > SAME && reached < 0 === missing < 0) {
    answers.set(key, []);
    return false;
  }
  search: for (const factor of missing < 0 ? TIGHTER : WIDER)
    for (const [place, { listNode }] of table.cells.entries()) {
      if (done.has(listNode)) continue;
      const flow = change(listNode, factor);
      if (!flow || flow.height > flows.get(listNode).height !== missing > 0) continue;
      done.add(listNode);
      const last = flows.get(listNode);
      flows.set(listNode, flow);
      const rest = stated.height - total();
      if (Math.abs(rest) > SAME && rest < 0 !== missing < 0) {
        // One line too many. Another cell is the one that differs.
        flows.set(listNode, last);
        continue;
      }
      chosen.push([place, factor]);
      if (Math.abs(rest) <= SAME) break search;
    }
  const found = settled();
  if (!found) for (const [listNode, flow] of old) flows.set(listNode, flow);
  if (answers.size > 4000) answers.clear();
  answers.set(key, found ? chosen : []);
  return found;
}

// A single inline table can be shorter than the paper in the source,
// but split when the substituted font is wider. In a full-width final
// cell, try the widest Korean advance that keeps all the text on paper.
function fitFallbackCell(table, flows, before, total, measure, again, paper) {
  if (
    !paper ||
    !(before > paper.height && table.stated.height > 0 && table.stated.height <= paper.height) ||
    table.parentTableNode != null ||
    table.sourceCaption ||
    table.anchorUnit !== 0 ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    table.pagination?.page_break !== 'cell' ||
    table.rows < 2 ||
    !paper.content?.fontFaces?.some((face) => face.name === '한컴 윤고딕 230')
  )
    return false;
  const cell = table.cells.at(-1);
  if (
    !cell ||
    cell.row !== table.rows - 1 ||
    cell.column !== 0 ||
    cell.rowSpan !== 1 ||
    cell.columnSpan !== table.columns
  )
    return false;
  const id = cell.listNode,
    prior = flows.get(id);
  if (
    !prior ||
    prior.rows.length > MOST_LINES ||
    prior.turned ||
    prior.columns ||
    prior.cellPageBreaks?.length ||
    prior.flowPictures?.length ||
    prior.floatingTables?.length ||
    prior.rows.some((row) => row.transform || row.text?.includes('\ufffc')) ||
    table.stated.number?.() == null
  )
    return false;
  const { sourceAt } = createCharacterFontLookup(paper.content);
  for (const factor of TIGHTER) {
    let used = false;
    const flow = again(id, (text, p, unit, kind) => {
      const size = measure(text, p, unit, kind);
      if (kind !== 'text' || !p?.tableCell || !/^[가-힣]$/.test(text) || !(size?.width > 0))
        return size;
      const shape = paragraphCharacterRange(p, unit)?.charShapeId;
      if (!yoonGothicCell(paper.content.format, sourceAt(shape, p.text, unit))) return size;
      used = true;
      return {
        ...size,
        width: size.width * factor,
        ...(size.advance !== undefined && { advance: size.advance * factor }),
      };
    });
    if (!used || !flow) return false;
    if (!(flow.height < prior.height)) continue;
    flows.set(id, flow);
    const height = total();
    if (height <= paper.height && height >= table.stated.height - SAME) return true;
    flows.set(id, prior);
  }
  return false;
}
