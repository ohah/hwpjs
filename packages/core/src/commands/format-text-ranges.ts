import { copyOwned } from '../state/owned.ts';
import { textRows } from '../state/text-tools.ts';
import type { EditorState, StateToken } from '../state/editor-state.ts';
import type { FormattingPatch } from './formatting-patch.ts';
import { validateToken } from './selection.ts';
// @ts-ignore Shared monotone display/source mapper; no Native wire is produced.
import { sourceTextChanges } from '../../../../web/preview/text-offsets.mjs';

export interface FormatTextRangesRequest {
  readonly schemaVersion: 1;
  /** One range for each paragraph. An empty one takes paragraph formatting only. */
  readonly ranges: readonly Readonly<{
    section: number;
    paragraph: number;
    startUnit: number;
    endUnit: number;
  }>[];
  readonly patch: FormattingPatch;
  /** Applied instead when every range has this value already, as a button that turns bold off. */
  readonly whenAll?: Readonly<{
    field: string;
    value: string | number | boolean;
    patch: FormattingPatch;
  }>;
  /** Undo and redo take this edit and the one before it together. */
  readonly undoWithPrevious?: true;
  readonly layoutToken: StateToken;
  readonly stateVersion: number;
}

/** The ranges as the engine selects them. */
export function formatTextRangeSelectors(state: EditorState, input: FormatTextRangesRequest) {
  const request = copyOwned(input);
  const keys = [
    'schemaVersion',
    'ranges',
    'patch',
    'whenAll',
    'undoWithPrevious',
    'layoutToken',
    'stateVersion',
  ];
  if (
    request?.schemaVersion !== 1 ||
    !Array.isArray(request.ranges) ||
    !request.ranges.length ||
    Object.keys(request).some((key) => !keys.includes(key))
  )
    throw Error('InvalidFormatTextRangesRequest');
  validateToken(request.layoutToken, state, true);
  if (request.stateVersion !== state.stateVersion) throw Error('StaleFormattingSelection');
  const { character, reset } = request.patch;
  const letters = character !== undefined || reset !== undefined;
  const { format } = state.content as { format?: string };
  const rows = new Map(textRows(state).map((row) => [`${row.section}:${row.paragraph}`, row]));
  const seen = new Set<string>();
  const selectors = request.ranges.flatMap(({ section, paragraph, startUnit, endUnit }) => {
    const key = `${section}:${paragraph}`,
      row = rows.get(key);
    if (!row || seen.has(key)) throw Error('InvalidParagraph');
    seen.add(key);
    if (
      ![startUnit, endUnit].every((unit) => Number.isSafeInteger(unit) && unit >= 0) ||
      endUnit < startUnit ||
      endUnit > row.text.length
    )
      throw Error('InvalidTextPosition');
    if (row.editable !== true) throw Error('SelectionNotEditable');
    if (letters && startUnit === endUnit) return [];
    const [range] = sourceTextChanges(
      [{ startUnit, endUnit }],
      format === 'hwp5' ? row.sourceOffsets : undefined,
    );
    return [
      {
        kind: 'original-paragraph',
        section,
        paragraph,
        ...(letters && { ranges: [{ startUnit: range.startUnit, endUnit: range.endUnit }] }),
      },
    ];
  });
  if (!selectors.length) throw Error('EmptyCharacterSelection');
  return selectors;
}
