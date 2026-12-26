import { attachCreatedTableAbilities } from './created-table-content.mjs';
import { attachTabSources } from './tab-source-content.mjs';

/** Objects have places of their own in a display; other controls than tabs do as well. */
const ordinary = (text) => !/[^\P{Cc}\t]|\ufffc/u.test(text);
const none = (list) => list === null || list === undefined || list.length === 0;
/** The names under which a display keeps the number of a paragraph. */
const PARAGRAPH = new Set([
  'paragraph',
  'hostParagraph',
  'nextMergeParagraph',
  'previousMergeParagraph',
  'captionParagraphs',
  'paragraphs',
]);
/** Resources of the header, which name no paragraph. There are thousands of them. */
const HEADER =
  /^(?:character[A-Z].*|paragraph(?:Shapes|Borders?.*)|font[A-Z].*|tabDefinitions|tableCreationResources)$/;
const ORDINAL = /문단 (\d+)/;

/**
 * What changes in a value when the paragraphs behind `last` count `shift` more, or null when
 * nothing does. The sections of a document count their paragraphs together.
 */
function renumber(value, key, move) {
  if (typeof value === 'number')
    return value > move.last && PARAGRAPH.has(key) ? { value: value + move.shift } : null;
  if (typeof value === 'string') {
    if (key !== 'label') return null;
    const ordinal = Number(ORDINAL.exec(value)?.[1]);
    if (!(ordinal - 1 > move.last)) return null;
    return { value: value.replace(ORDINAL, `문단 ${ordinal + move.shift}`) };
  }
  if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return null;
  if (Array.isArray(value)) {
    // A cell or a caption lists the paragraphs in it, so also the one that came or went.
    if (PARAGRAPH.has(key) && value.includes(move.last)) {
      const numbers = value
        .filter((number) => move.shift > 0 || number !== move.last)
        .map((number) => (number > move.last ? number + move.shift : number));
      if (move.shift > 0) numbers.splice(numbers.indexOf(move.last) + 1, 0, move.last + 1);
      return { value: numbers };
    }
    const items = [];
    for (let index = 0; index < value.length; index++) {
      const patch = renumber(value[index], key, move);
      if (patch) items.push([index, patch]);
    }
    return items.length ? { items } : null;
  }
  const fields = [];
  for (const name of Object.keys(value)) {
    const patch = renumber(value[name], name, move);
    if (patch) fields.push([name, patch]);
  }
  return fields.length ? { fields } : null;
}

/** Whether anything but the paragraph itself is kept for it: a break, a page number, a note. */
function named(content, paragraph) {
  const names = (value, depth) => {
    if (value === null || typeof value !== 'object' || ArrayBuffer.isView(value)) return false;
    if (Array.isArray(value)) return value.some((item) => names(item, depth));
    if (value.paragraph === paragraph || value.hostParagraph === paragraph) return true;
    return depth > 0 && Object.values(value).some((item) => names(item, depth - 1));
  };
  for (const [key, value] of Object.entries(content)) {
    if (key === 'paragraphs' || key === 'paragraphFlows' || HEADER.test(key)) continue;
    if (names(value, 3)) return true;
  }
  return false;
}

/** A paragraph of plain text that nothing counts and that holds nothing. */
const plainRow = (row) =>
  row?.plainEditable === true &&
  row.clipped !== true &&
  row.anchorEditable === false &&
  ordinary(row.text) &&
  row.characterRangesError === undefined &&
  row.tabSourcesError === undefined &&
  row.paragraphShape?.heading?.kind === 'none' &&
  [
    'fieldLabels',
    'manualFormulaResults',
    'automaticNumbers',
    'automaticNumberPrefixes',
    'dutmal',
    'equations',
    'equationPaint',
  ].every((key) => none(row[key]));
/** An empty paragraph of the body that holds nothing at all has a line without a letter. */
const flowNow = (editor, flow, paragraph, text) => ({
  ...flow,
  paragraph,
  empty_line_eligible:
    text === '' && flow.top_level === true && editor.emptyLineEligible(flow.section, paragraph + 1),
});
/** The rest of what a page knows of it is that of its source, which both halves of it share. */
const plainFlow = (flow) =>
  flow?.page_break === false &&
  flow.column_break === false &&
  none(flow.column_changes) &&
  none(flow.control_shapes) &&
  flow.host !== 'drawing' &&
  flow.page_number_source === null;

/** One paragraph as the editor has it now, with what it shares with the row it came from. */
function rowNow(editor, row, paragraph, text, neighbors) {
  const { section } = row;
  if (
    !editor.canEdit(section, paragraph + 1) ||
    editor.anchorText(section, paragraph + 1) !== text ||
    editor.paragraphShapeId(section, paragraph + 1) !== row.paraShapeId
  )
    return null;
  const characterRanges = editor.characterRanges(section, paragraph + 1);
  if (characterRanges.at(-1)?.end !== text.length) return null;
  const now = {
    ...row,
    paragraph,
    label: row.label.replace(ORDINAL, `문단 ${paragraph + 1}`),
    text,
    anchoredSplitAvailable: row.anchoredSplitAvailable && text.includes('\t'),
    characterRanges,
    ...neighbors,
  };
  attachTabSources(editor, { paragraphs: [now] });
  return now.tabSourcesError === undefined ? now : null;
}

/** Dividing or joining paragraphs can close the labels of fields in others. Few documents have any. */
const fieldsStay = (editor, rows, { section, last, shift }) =>
  rows.every((row) => {
    if (row.section !== section || (none(row.fieldLabels) && !row.fieldReadOnlyReason)) return true;
    const paragraph = row.paragraph + (row.paragraph > last ? shift : 0) + 1;
    try {
      const labels = editor.fieldLabels(section, paragraph);
      return !row.fieldReadOnlyReason && JSON.stringify(labels) === JSON.stringify(row.fieldLabels);
    } catch (error) {
      return error.message === row.fieldReadOnlyReason;
    }
  });

/**
 * How the display follows from the one before when Enter divides a paragraph of plain text, or two
 * of them become one. All others only count one more or one less, so nothing else is read again.
 * Null when more could have changed; the caller then reads the whole display.
 */
export function paragraphPatch(
  editor,
  before,
  { kind, section, paragraph, atUnit, endUnit },
  difference,
) {
  if (
    before.format !== 'hwpx' ||
    before.window ||
    before.viewKind ||
    before.limited !== false ||
    !none(before.createdTables) ||
    before.createdTableHostPending ||
    !none(before.formulas) ||
    !none(before.paragraphFlowErrors)
  )
    return null;
  const rows = before.paragraphs,
    flows = before.paragraphFlows;
  if (!Array.isArray(flows)) return null;
  const at = (list, number) =>
    list.findIndex((item) => item.section === section && item.paragraph === number);
  const index = at(rows, paragraph),
    flowIndex = at(flows, paragraph),
    row = rows[index],
    flow = flows[flowIndex],
    split = kind === 'split',
    second = split ? null : rows[index + 1];
  if (!plainRow(row) || !plainFlow(flow) || named(before, paragraph)) return null;
  // The number of the last paragraph that keeps its own.
  const last = split ? paragraph : paragraph + 1,
    shift = split ? 1 : -1;
  if (!split) {
    if (
      second?.section !== section ||
      second.paragraph !== last ||
      row.nextMergeParagraph !== last ||
      second.selectionOwner !== row.selectionOwner ||
      !plainRow(second) ||
      flows[flowIndex + 1]?.section !== section ||
      flows[flowIndex + 1].paragraph !== last ||
      !plainFlow(flows[flowIndex + 1]) ||
      named(before, last)
    )
      return null;
  }
  const move = { section, last, shift };
  if (!fieldsStay(editor, rows, move)) return null;
  const next = (number) => (Number.isInteger(number) ? number + shift : null);
  const inserted = [];
  let first;
  if (split) {
    const start = atUnit,
      end = endUnit ?? atUnit;
    if (!(start >= 0 && start <= end && end <= row.text.length)) return null;
    first = rowNow(editor, row, paragraph, row.text.slice(0, start), {
      nextMergeParagraph: paragraph + 1,
    });
    const other = rowNow(editor, row, paragraph + 1, row.text.slice(end), {
      nextMergeParagraph: next(row.nextMergeParagraph),
      previousMergeParagraph: paragraph,
    });
    if (!other) return null;
    inserted.push(other);
  } else
    first = rowNow(editor, row, paragraph, row.text + second.text, {
      nextMergeParagraph: next(second.nextMergeParagraph),
    });
  if (!first) return null;
  const items = [[index, { value: first }]];
  // A paragraph that holds a table is followed by one behind the cells of it.
  for (let place = 0; place < index; place++)
    if (rows[place].nextMergeParagraph > last)
      items.push([
        place,
        { fields: [['nextMergeParagraph', { value: rows[place].nextMergeParagraph + shift }]] },
      ]);
  const runs = (list, from, keysOf) => {
    const moves = [];
    for (let place = from; place < list.length; place++) {
      const keys = keysOf(list[place]),
        run = moves.at(-1);
      if (run && run[2] === keys) run[1]++;
      else moves.push([place + shift, 1, keys]);
    }
    return moves;
  };
  const own = [
      ['paragraph', 'label'],
      ['paragraph', 'label', 'nextMergeParagraph'],
      ['paragraph', 'label', 'previousMergeParagraph'],
      ['paragraph', 'label', 'nextMergeParagraph', 'previousMergeParagraph'],
    ],
    behind = split ? paragraph : last;
  const fields = [
    [
      'paragraphs',
      {
        splice: {
          at: index + 1,
          removed: split ? 0 : 1,
          inserted,
          moves: runs(
            rows,
            index + (split ? 1 : 2),
            (item) =>
              own[
                (item.nextMergeParagraph === null ? 0 : 1) +
                  (item.previousMergeParagraph !== null && item.previousMergeParagraph >= behind
                    ? 2
                    : 0)
              ],
          ),
          items: items.sort((one, other) => one[0] - other[0]),
        },
      },
    ],
    ['totalParagraphs', { value: before.totalParagraphs + shift }],
  ];
  const counted = ['paragraph'],
    flowItems = [[flowIndex, { value: flowNow(editor, flow, paragraph, first.text) }]];
  for (let place = 0; place < flows.length; place++)
    for (const name of ['note_context', 'memo_context']) {
      const patch = renumber(flows[place][name], name, move);
      if (patch)
        flowItems.push([place + (place > flowIndex ? shift : 0), { fields: [[name, patch]] }]);
    }
  fields.push([
    'paragraphFlows',
    {
      splice: {
        at: flowIndex + 1,
        removed: split ? 0 : 1,
        inserted: split ? [flowNow(editor, flow, paragraph + 1, inserted[0].text)] : [],
        moves: runs(flows, flowIndex + (split ? 1 : 2), () => counted),
        items: flowItems.sort((one, other) => one[0] - other[0]),
      },
    },
  ]);
  // Until the first of these edits the source does not count the paragraphs of its marks.
  const uncounted = before.hwpxPageNumberSource?.sections?.some(
    ({ position, laterPositions, controls }) =>
      [position, ...(laterPositions ?? []), ...(controls ?? [])].some(
        (mark) => mark?.paragraph === null,
      ),
  );
  if (uncounted) {
    const patch = difference(before.hwpxPageNumberSource, editor.pageNumberDisplaySource());
    if (patch) fields.push(['hwpxPageNumberSource', patch]);
  }
  for (const name of Object.keys(before)) {
    if (uncounted && name === 'hwpxPageNumberSource') continue;
    if (name === 'paragraphs' || name === 'paragraphFlows' || HEADER.test(name)) continue;
    const patch = renumber(before[name], name, move);
    if (patch) fields.push([name, patch]);
  }
  fields.push(...abilityFields(editor, before));
  return { fields };
}

/** What the editor can do with new tables follows from it alone, and turns on with its history. */
export function abilityFields(editor, before) {
  const { format, limited, window, viewKind } = before;
  const now = attachCreatedTableAbilities(
    editor,
    { format, limited, window, viewKind },
    before.tableCreationAvailable,
  );
  return Object.entries(now)
    .filter(([key, value]) => typeof value === 'boolean' && before[key] !== value)
    .map(([key, value]) => [key, { value }]);
}
