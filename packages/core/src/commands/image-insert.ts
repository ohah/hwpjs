import type { CreatedCellTextTarget, CreatedCellTextObservation } from './created-cell-text.ts';
import { createCommand, type SelectionTarget } from './commands.ts';
import type { EditorState } from '../state/editor-state.ts';
import { currentInlineObjectInsertCaret } from './inline-object-insert.ts';
import {
  captureInlineObjectCreateTarget,
  admitInlineObjectCreateTarget,
  type InlineObjectCreateTarget,
} from './inline-object-owner.ts';
import { validateCurrentCaret } from './current-caret.ts';
import { selectionMessage } from './selection.ts';
import {
  checkedImageInsertOptions,
  imageInsertProjectionAllowed,
} from '../../../../js/live-image-insertion.mjs';
import { isSplitPictureContinuation } from '../../../../js/picture-cell-members.mjs';
import { matchesSpanningPictureCell } from '../../../../js/spanning-picture-cell.mjs';
import { inlineInsertRecord } from '../../../../js/hwpx-inline-object-record.mjs';
export interface ImageInsertOptions {
  readonly imageBytes: Uint8Array;
  readonly width: number;
  readonly height: number;
}
export interface InsertImagePayload {
  readonly target: SelectionTarget | InlineObjectCreateTarget | CreatedCellTextTarget;
  readonly selectionVersion: number;
  readonly options: ImageInsertOptions;
}
export const INSERT_IMAGE_COMMAND = createCommand<InsertImagePayload>('insert-image');
export function captureImageInsertPayload(input: unknown): InsertImagePayload {
  const p = inlineInsertRecord(input, ['target', 'selectionVersion', 'options']);
  if (
    typeof p.selectionVersion !== 'number' ||
    !Number.isSafeInteger(p.selectionVersion) ||
    p.selectionVersion < 0
  )
    throw Error('InvalidImageSelectionVersion');
  const space = Object.getOwnPropertyDescriptor(p.target ?? {}, 'coordinateSpace')?.value;
  // Keep the issued object intact. Only the editor's WeakMap can resolve it.
  const target =
    space === 'created-cell-utf16'
      ? p.target
      : space === 'inline-object'
        ? captureInlineObjectCreateTarget(p.target)
        : inlineInsertRecord(p.target, [
            'editorId',
            'documentId',
            'generation',
            'operationRevision',
            'viewRevision',
            'coordinateSpace',
            'format',
            'owner',
            'section',
            'paragraph',
            'startUnit',
            'endUnit',
            'affinity',
          ]);
  return {
    target: target as InsertImagePayload['target'],
    selectionVersion: p.selectionVersion,
    options: checkedImageInsertOptions(p.options) as ImageInsertOptions,
  };
}
export function requireImageInsertProjection(content?: Readonly<Record<string, unknown>>) {
  if (!imageInsertProjectionAllowed(content)) throw Error('ImageInsertionRequiresFullDocument');
}
// Only image insertion can extend the ordinary body policy to a source cell.
// Native rechecks the current physical table, list and paragraph on commit.
function requireImageSourceCell(
  state: Pick<EditorState, 'content'>,
  section: number,
  paragraph: number,
) {
  const content = state.content as {
    cellImageInsertionAvailable?: boolean;
    paragraphs?: readonly {
      section: number;
      paragraph: number;
      createdCell?: unknown;
      tableCell?: { tableNode: number; listNode: number; rowSpan: number; columnSpan: number };
    }[];
  };
  const row = content.paragraphs?.find((p) => p.section === section && p.paragraph === paragraph);
  const cell = row?.tableCell;
  if (
    content.cellImageInsertionAvailable !== true ||
    !cell ||
    row?.createdCell ||
    ((cell.rowSpan !== 1 || cell.columnSpan !== 1) &&
      !matchesSpanningPictureCell(content, row, 'insert'))
  )
    throw Error('UnsupportedPictureInsertionHost');
}

export function currentImageInsertCaret(
  state: Parameters<typeof validateCurrentCaret>[0],
  target: SelectionTarget,
  version: number,
) {
  if (target?.format === 'hwp5' && target.owner !== `section:${target.section}:body`) {
    const row = validateCurrentCaret(state, target, version, {
      stale: 'StaleInlineObjectInsertSelection',
      requiresCaret: 'InlineObjectInsertionRequiresCaret',
    });
    requireImageSourceCell(state, target.section, target.paragraph);
    if (
      (row.currentReference as { kind?: string } | undefined)?.kind !== 'original' &&
      !isSplitPictureContinuation(state.content, row)
    )
      throw Error('UnsupportedPictureInsertionHost');
    return row;
  }
  return currentInlineObjectInsertCaret(state, target, version);
}

export function admitImageInsertTarget(
  state: Parameters<typeof admitInlineObjectCreateTarget>[0],
  target: InlineObjectCreateTarget,
  version: number,
) {
  const content = state.content as Record<string, unknown> | undefined;
  const kind = target.address.owner?.kind;
  if (
    target.format !== 'hwpx' ||
    (kind !== 'body' &&
      (content?.cellImageInsertionAvailable !== true ||
        (kind !== 'sourceCell' &&
          !(kind === 'createdCell' && content.createdCellImageInsertionAvailable === true))))
  )
    throw Error('UnsupportedPictureInsertionHost');
  const address = admitInlineObjectCreateTarget(state, target, version);
  if (address.owner.kind === 'sourceCell') {
    if (address.paragraph === undefined) throw Error('UnsupportedPictureInsertionHost');
    requireImageSourceCell(state, address.section, address.paragraph - 1);
  }
  return address;
}

export function imageInsertMessage(
  payload: InsertImagePayload,
  state: EditorState,
  created?: Pick<
    WeakMap<CreatedCellTextTarget, { state: EditorState; observation: CreatedCellTextObservation }>,
    'get'
  >,
) {
  inlineInsertRecord(payload, ['target', 'selectionVersion', 'options']);
  const content = state.content as Record<string, unknown> | undefined;
  if (state.status !== 'ready') throw Error('EditorNotReady');
  if (state.historyRecoveryRequired) throw Error('HistoryRecoveryRequired');
  if (content?.readOnly || (state.capabilities as { readOnly?: boolean })?.readOnly)
    throw Error('ReadOnlyDocument');
  requireImageInsertProjection(content);
  if (
    state.nativeHistoryStats?.protocolVersion !== 2 ||
    !Number.isSafeInteger(state.nativeHistoryRevision) ||
    state.nativeHistoryRevision! < 0 ||
    state.nativeHistoryRevision! >= 0xffffffff
  )
    throw Error('HistoryV2Required');
  if (content?.imageInsertionAvailable !== true) throw Error('ImageInsertionUnavailable');
  const t = payload.target;
  const options = checkedImageInsertOptions(payload.options) as ImageInsertOptions;
  if (t.coordinateSpace === 'created-cell-utf16') {
    const found = created?.get(t);
    if (!found) throw Error('ForeignCreatedCellTextTarget');
    const { observation: o } = found;
    if (
      found.state !== state ||
      payload.selectionVersion !== state.stateVersion ||
      o.binding.revision !== state.nativeHistoryRevision ||
      o.text !== t.text
    )
      throw Error('StaleCreatedCellTextTarget');
    if (
      content.format !== 'hwp5' ||
      o.format !== 'hwp5' ||
      t.format !== 'hwp5' ||
      content.cellImageInsertionAvailable !== true ||
      content.createdCellImageInsertionAvailable !== true
    )
      throw Error('UnsupportedPictureInsertionHost');
    if (t.startUnit !== t.endUnit) throw Error('InlineObjectInsertionRequiresCaret');
    const ref = o.reference as Record<string, unknown> | undefined;
    const { section, identity, row, column } = o.selector;
    if (
      ref?.kind !== 'cell' ||
      ref.section !== section ||
      ref.id !== identity ||
      ref.row !== row ||
      ref.column !== column
    )
      throw Error('InvalidCurrentImageReference');
    return {
      kind: 'insert-image' as const,
      request: { reference: ref, start: t.startUnit, ...options },
    };
  }
  if (t.coordinateSpace === 'inline-object') {
    const target = admitImageInsertTarget(state, t, payload.selectionVersion);
    return { kind: 'insert-image' as const, request: { target, ...options } };
  }
  currentImageInsertCaret(state, t, payload.selectionVersion);
  // HWPX requires Native-issued owner proof; no guessed physical paragraph.
  if (t.format !== 'hwp5') throw Error('ImageInsertionOwnerRequired');
  const mapped = selectionMessage(t, state);
  if (!mapped.reference) throw Error('InvalidCurrentImageReference');
  return {
    kind: 'insert-image' as const,
    request: { reference: mapped.reference, start: mapped.startUnit, ...options },
  };
}
