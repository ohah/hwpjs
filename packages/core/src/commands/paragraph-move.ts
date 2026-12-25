import { createCommand, type SelectionTarget } from './commands.ts';
import { inlineInsertRecord } from '../../../../js/hwpx-inline-object-record.mjs';
import { PARAGRAPH_MOVE_DIRECTIONS } from '../../../../js/paragraph-move.mjs';
import type { EditorState } from '../state/editor-state.ts';
import type { ParagraphMoveDirection, ParagraphMoveMessage } from './paragraph-move-dto.ts';
import { captureHwp5NoteSelection } from './note-insert.ts';
import { selectionMessage } from './selection.ts';
// @ts-ignore The renderer's canonical table, list and explicit owner.
import { paragraphSelectionOwner } from '../../../../web/preview/paragraph-selection.mjs';

export type { ParagraphMoveDirection } from './paragraph-move-dto.ts';

export interface MoveParagraphsPayload {
  readonly direction: ParagraphMoveDirection;
  /** A place in the first paragraph. The caret goes along with it. */
  readonly target: SelectionTarget;
  /** The last paragraph that goes along, in the same text. */
  readonly lastParagraph: number;
  readonly selectionVersion: number;
}
/** Exchange paragraphs with the one above or below them in the body, a cell or a box. */
export const MOVE_PARAGRAPHS_COMMAND = createCommand<MoveParagraphsPayload>('move-paragraphs');

export function captureMoveParagraphsPayload(input: unknown): MoveParagraphsPayload {
  const { direction, target, lastParagraph, selectionVersion } = inlineInsertRecord(input, [
    'direction',
    'target',
    'lastParagraph',
    'selectionVersion',
  ]);
  if (!PARAGRAPH_MOVE_DIRECTIONS.includes(direction as ParagraphMoveDirection))
    throw Error('InvalidParagraphMoveDirection');
  for (const value of [lastParagraph, selectionVersion])
    if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0)
      throw Error('InvalidParagraphMoveInteger');
  return {
    direction: direction as ParagraphMoveDirection,
    target: captureHwp5NoteSelection(target),
    lastParagraph: lastParagraph as number,
    selectionVersion: selectionVersion as number,
  };
}

export function getParagraphMoveAvailability(state: EditorState): {
  enabled: boolean;
  reason?: string;
} {
  const refuse = (reason: string) => ({ enabled: false, reason });
  const c = state.content as Record<string, unknown> | undefined;
  if (state.status !== 'ready') return refuse('EditorNotReady');
  if (state.historyRecoveryRequired) return refuse('HistoryRecoveryRequired');
  if (c?.readOnly || (state.capabilities as Record<string, unknown> | undefined)?.readOnly)
    return refuse('ReadOnlyDocument');
  if (c?.paragraphMoveAvailable !== true) return refuse('ParagraphMoveUnavailable');
  if (c.limited || c.window) return refuse('ParagraphMoveRequiresFullDocument');
  if (
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    !Number.isSafeInteger(state.nativeHistoryRevision)
  )
    return refuse('HistoryV2Required');
  return { enabled: true };
}

export function moveParagraphsMessage(
  p: MoveParagraphsPayload,
  state: EditorState,
): ParagraphMoveMessage {
  const available = getParagraphMoveAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  if (p.selectionVersion !== state.stateVersion) throw Error('StaleParagraphMoveSelection');
  const { section, paragraph, reference } = selectionMessage(p.target, state, true);
  const { paragraphs } = state.content as {
    paragraphs: { section: number; paragraph: number }[];
  };
  // Cells and boxes between the first and the last one belong to them and go along.
  const count = paragraphs.filter(
    (row) =>
      row.section === p.target.section &&
      row.paragraph >= p.target.paragraph &&
      row.paragraph <= p.lastParagraph &&
      paragraphSelectionOwner(row) === p.target.owner,
  ).length;
  if (!count) throw Error('UnsupportedParagraphMoveOwner');
  if (p.target.format === 'hwpx')
    return {
      kind: 'move-paragraphs',
      request: { direction: p.direction, section, paragraph, count },
    };
  if (!reference) throw Error('UnsupportedParagraphMoveOwner');
  return { kind: 'move-paragraphs', request: { direction: p.direction, reference, count } };
}
