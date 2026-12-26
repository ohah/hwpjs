import type { EditorState } from '../state/editor-state.ts';
import { createTextMatcher, type TextMatchOptions } from '../state/text-matcher.ts';
import { isWellFormedText } from '../state/text-scalar.ts';
// @ts-ignore Canonical display ownership and source positions.
import * as selection from '../../../../web/preview/paragraph-selection.mjs';

/** Text from one paragraph to the same or a later one of a body, a cell or a text box. */
export interface TextStretch {
  readonly section: number;
  readonly first: number;
  readonly startUnit: number;
  readonly last: number;
  readonly endUnit: number;
}
export interface TextStretchEdit extends TextStretch {
  /** The new text. A line feed ends a paragraph. */
  readonly text: string;
}
type Row = Record<string, any> & { section: number; paragraph: number; text: string };
const LIMIT = 4096;

function rowsOf(state: EditorState): readonly Row[] {
  const content = state.content as Record<string, any> | undefined;
  if (
    !['hwp5', 'hwpx'].includes(content?.format) ||
    content!.window != null ||
    content!.limited === true ||
    content!.totalParagraphs !== content!.paragraphs?.length
  )
    throw Error('IncompleteDocumentTextSnapshot');
  return content!.paragraphs;
}
const inOrder = (a: TextStretch, b: TextStretch) =>
  a.section - b.section || a.first - b.first || a.startUnit - b.startUnit;

/** Every place of a text in which a line feed stands for the end of a paragraph, in order. */
export function findTextStretches(
  state: EditorState,
  query: string,
  match?: TextMatchOptions,
): readonly TextStretch[] {
  const matches = createTextMatcher(query, match);
  const texts = new Map<string, Row[]>();
  for (const row of rowsOf(state)) {
    const owner: string | null = selection.paragraphSelectionOwner(row);
    const key = owner ?? `${row.section}:${row.paragraph}`;
    const own = texts.get(key);
    if (own) own.push(row);
    else texts.set(key, [row]);
  }
  const found: TextStretch[] = [];
  for (const rows of texts.values()) {
    const starts: number[] = [];
    let length = 0;
    for (const row of rows) {
      starts.push(length);
      length += row.text.length + 1;
    }
    let first = 0;
    for (const { startUnit, endUnit } of matches(rows.map((row) => row.text).join('\n'))) {
      while (first + 1 < rows.length && starts[first + 1] <= startUnit) first++;
      let last = first;
      while (last + 1 < rows.length && starts[last + 1] <= endUnit) last++;
      if (found.length >= LIMIT) throw Error('ReplaceAllPlanLimitExceeded');
      found.push({
        section: rows[first].section,
        first: rows[first].paragraph,
        startUnit: startUnit - starts[first],
        last: rows[last].paragraph,
        endUnit: endUnit - starts[last],
      });
    }
  }
  return found.sort(inOrder);
}

/**
 * The ranges of the engine for each stretch, from the last one of the document to the first, so
 * that an edit leaves the places of those after it alone.
 */
export function planTextStretches(state: EditorState, edits: readonly TextStretchEdit[]) {
  const rows = rowsOf(state);
  if ((state.content as { readOnly?: boolean }).readOnly === true) throw Error('ReadOnlyDocument');
  if (!Array.isArray(edits) || !edits.length || edits.length > LIMIT)
    throw Error('InvalidReplaceTextRangesRequest');
  const places = new Map(rows.map((row, index) => [`${row.section}:${row.paragraph}`, index]));
  return [...edits]
    .sort((a, b) => b.section - a.section || b.last - a.last || b.endUnit - a.endUnit)
    .map(({ section, first, startUnit, last, endUnit, text }) => {
      if (typeof text !== 'string' || !isWellFormedText(text))
        throw Error('InvalidReplacementText');
      const from = places.get(`${section}:${first}`),
        to = places.get(`${section}:${last}`);
      if (from === undefined || to === undefined || to < from) throw Error('InvalidParagraph');
      const ranges = selection.paragraphSelectionRanges(
        rows.slice(from, to + 1) as any[],
        { section, paragraph: first, unit: startUnit },
        { section, paragraph: last, unit: endUnit },
        selection.paragraphSelectionOwner,
        { includeEmpty: true, nested: false },
      );
      if (!ranges) throw Error('InvalidReplaceTextRangesRequest');
      for (const { paragraph } of ranges) {
        const row = rows[places.get(`${section}:${paragraph}`)!];
        if (
          row.fieldReadOnlyReason ||
          row.textSourcePolicyError ||
          row.manualFormulaResults?.length
        )
          throw Error('UnsupportedReplaceAllFieldOwner');
        if (row.editable !== true) throw Error('SelectionNotEditable');
      }
      return { ranges, text };
    });
}
