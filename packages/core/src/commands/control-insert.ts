import { createCommand, type SelectionTarget } from './commands.ts';
import {
  captureInlineObjectCreateTarget,
  admitInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from './inline-object-owner.ts';
import type { EditorState } from '../state/editor-state.ts';
import type { ParagraphSelectionOptions } from '../state/paragraph-selection.ts';
import { inlineInsertRecord } from '../../../../js/hwpx-inline-object-record.mjs';
import { checkedControlInsertOptions } from '../../../../js/control-insert.mjs';
import { selectionMessage, validateSelection } from './selection.ts';
import { selectsBodyOrCell, standsApart, takesLink } from './text-owner.ts';
import { captureHwp5NoteSelection } from './note-insert.ts';
import type { ControlInsertMessage, ControlInsertOptions } from './control-insert-dto.ts';
export type {
  DrawingInsertKind,
  PageAreaInsertKind,
  ControlInsertKind,
  DrawingInsertBox,
  MemoInsertValues,
  PageNumberInsertValues,
  ColumnsInsertValues,
  ColumnWidth,
  BackgroundImage,
  PageBackground,
  PageBorderInsertValues,
  PageAreaPagesInsertValues,
  DocumentInfoValues,
  TabStopInsertValues,
  TabStopPlace,
  DocumentProperties,
  MasterPageProperties,
  MasterPageSide,
  MasterPageText,
  MasterPageValues,
  SectionSettingsValues,
  CrossReferenceInsertValues,
  ReferenceSources,
  FieldText,
  ParagraphStyleInsertValues,
  NumberingInsertValues,
  NumberingFormat,
  NumberingLevel,
  PageBorderLine,
  NewNumberInsertValues,
  PageHidingInsertValues,
  CaptionInsertValues,
  ClickFieldInsertValues,
  ResultFieldInsertValues,
  DutmalInsertValues,
  OverlapInsertValues,
  BookmarkInsertValues,
  PageAreaInsertArea,
  ControlInsertResources,
  ControlInsertOptions,
} from './control-insert-dto.ts';

/** The place may be any body paragraph. It does not need to hold the caret. */
export interface InsertControlPayload {
  /** HWPX takes the result of getInlineObjectInsertTarget. HWP5 takes a collapsed selection. */
  readonly target: InlineObjectCreateTarget | SelectionTarget;
  readonly selectionVersion: number;
  readonly options: ControlInsertOptions;
  /** Undo and redo take this edit and the one before it together. */
  readonly undoWithPrevious?: true;
}
/** Insert a drawing, a header, a footer, a field, a caption or a setting of a page. */
export const INSERT_CONTROL_COMMAND = createCommand<InsertControlPayload>('insert-control');

export function captureControlInsertPayload(input: unknown): InsertControlPayload {
  const joined = !!input && typeof input === 'object' && Object.hasOwn(input, 'undoWithPrevious');
  const p = inlineInsertRecord(input, [
    'target',
    'selectionVersion',
    'options',
    ...(joined ? ['undoWithPrevious'] : []),
  ]);
  if (joined && p.undoWithPrevious !== true) throw Error('InvalidControlInsertPayload');
  if (
    typeof p.selectionVersion !== 'number' ||
    !Number.isSafeInteger(p.selectionVersion) ||
    p.selectionVersion < 0
  )
    throw Error('InvalidControlInsertSelectionVersion');
  const hwp5 = Object.getOwnPropertyDescriptor(p.target ?? {}, 'format')?.value === 'hwp5';
  return {
    target: hwp5 ? captureHwp5NoteSelection(p.target) : captureInlineObjectCreateTarget(p.target),
    selectionVersion: p.selectionVersion,
    options: checkedControlInsertOptions(p.options) as ControlInsertOptions,
    ...(joined && { undoWithPrevious: true as const }),
  };
}

export function getControlInsertAvailability(state: EditorState): {
  enabled: boolean;
  reason?: string;
} {
  const c = state.content as Record<string, unknown> | undefined;
  const refuse = (reason: string) => ({ enabled: false, reason });
  if (state.status !== 'ready') return refuse('EditorNotReady');
  if (state.historyRecoveryRequired) return refuse('HistoryRecoveryRequired');
  if (c?.readOnly || (state.capabilities as { readOnly?: boolean } | undefined)?.readOnly)
    return refuse('ReadOnlyDocument');
  if (
    c?.controlInsertionAvailable !== true ||
    (c.format === 'hwpx' && c.inlineObjectPlacementVersion !== 1)
  )
    return refuse('ControlInsertionUnavailable');
  if (c.limited || c.window) return refuse('ControlInsertRequiresFullDocument');
  if (
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    !Number.isSafeInteger(state.nativeHistoryRevision)
  )
    return refuse('HistoryV2Required');
  return { enabled: true };
}

/** The place that a new control is tied to. Undo returns there. */
export function controlInsertPlace({
  target,
}: InsertControlPayload): ParagraphSelectionOptions | undefined {
  if (target.coordinateSpace !== 'inline-object')
    return {
      section: target.section,
      paragraph: target.paragraph,
      startUnit: target.startUnit,
    };
  // A cell made in this session has no place among the document's paragraphs.
  const { section, paragraph, unit } = target.address;
  return paragraph === undefined
    ? undefined
    : { section, paragraph: paragraph - 1, startUnit: unit };
}

/** The place after a drawing in the text line, where typing goes on. */
export function controlInsertCaret(
  payload: InsertControlPayload,
): ParagraphSelectionOptions | undefined {
  const { options } = payload;
  if (!('box' in options) || options.box?.inLine !== true) return undefined;
  const place = controlInsertPlace(payload);
  return place && { ...place, startUnit: place.startUnit + 1 };
}

export function controlInsertMessage(
  p: InsertControlPayload,
  state: EditorState,
): ControlInsertMessage & { readonly undoWithPrevious?: true } {
  const message = insertMessage(p, state);
  return p.undoWithPrevious ? { ...message, undoWithPrevious: true } : message;
}
function insertMessage(p: InsertControlPayload, state: EditorState): ControlInsertMessage {
  const available = getControlInsertAvailability(state);
  if (!available.enabled) throw Error(available.reason);
  const options = checkedControlInsertOptions(p.options);
  if (p.target.coordinateSpace === 'inline-object')
    return {
      kind: 'insert-control',
      request: {
        target: admitInlineObjectCreateTarget(
          state,
          p.target,
          p.selectionVersion,
          options.box?.inLine
            ? 'object'
            : (options.memo ?? options.clickField) !== undefined && 'field',
        ),
        ...options,
      },
    };
  const target = p.target;
  if (target.format !== 'hwp5' || (state.content as { format?: string })?.format !== 'hwp5')
    throw Error('UnsupportedControlInsertOwner');
  if (p.selectionVersion !== state.stateVersion) throw Error('StaleControlInsertSelection');
  if (target.startUnit !== target.endUnit) throw Error('ControlInsertionRequiresCaret');
  // The engine counts a tab or a control in this text as eight units.
  const field = options.memo ?? options.clickField;
  const about = field ? { ...target, endUnit: target.startUnit + field.length } : target;
  const row = validateSelection(about, state, true);
  // What stands in or around the text of a line can stand in a saved table cell too.
  // A definition is about a paragraph, which can stand there as well.
  const drawing = options.box?.inLine === true;
  const inText =
    field ??
    options.bookmark ??
    options.resultField ??
    options.dutmal ??
    options.overlap ??
    options.caption ??
    options.paragraphStyle ??
    options.numbering ??
    (drawing || options.cellPicture !== undefined || undefined);
  const stands = field
    ? takesLink(target)
    : drawing && standsApart(target)
      ? true
      : inText
        ? selectsBodyOrCell(target)
        : target.owner === `section:${target.section}:body`;
  if (
    !stands ||
    row.createdCell ||
    (row.tableCell && !inText) ||
    (row.drawingText && !field && !drawing) ||
    (row.drawingCaption && !drawing)
  )
    throw Error('UnsupportedControlInsertOwner');
  const { reference, startUnit, endUnit } = selectionMessage(
    about,
    state,
    field !== undefined && field.length > 0,
  );
  if (!reference) throw Error('UnsupportedControlInsertOwner');
  const length = endUnit - startUnit;
  return {
    kind: 'insert-control',
    request: {
      reference,
      start: startUnit,
      ...options,
      ...(options.memo && { memo: { ...options.memo, length } }),
      ...(options.clickField && { clickField: { ...options.clickField, length } }),
    },
  };
}
