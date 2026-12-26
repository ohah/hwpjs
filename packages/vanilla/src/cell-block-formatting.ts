import {
  FORMAT_TEXT_RANGES_COMMAND,
  type CommandResult,
  type FormattingPatch,
  type FormattingQueryResult,
  type FormatTextRangesRequest,
  type HeadlessEditor,
} from '@hwpjs/core';
// @ts-ignore Pure text rules shared with the plain preview.
import { cellRanges, cellSelectors } from '../../../web/preview/cell-block-text.mjs';
import {
  atomicRangePatch,
  queryAtomicRange,
} from '../../../web/preview/range-atomic-formatting.mjs';
// @ts-ignore The same observation as for a selection of several paragraphs.
import { rangeFormattingObservation } from '../../../web/preview/range-formatting-observation.mjs';
// @ts-ignore Canonical language order.
import { FONT_LANGUAGES } from '../../../js/font-face-identity.mjs';
import type { CellBlockPlace } from './cell-block-edit.ts';
import type { SurfaceFormattingIntent } from './surface.ts';

type State = ReturnType<HeadlessEditor['getEditorState']>;
type Settled = Readonly<{ result: CommandResult | null; current: boolean }>;
type Place = Readonly<{ section: number; row: number; column: number }>;

/** What a format asks for, in the words of the command that changes many ranges at once. */
export function cellFormattingPatch(intent: SurfaceFormattingIntent): FormattingPatch {
  switch (intent.kind) {
    case 'character-properties':
      return { character: { ...intent.properties } };
    case 'underline':
      return { character: { underline: { kind: intent.underlineKind } } };
    case 'strike':
      return { character: { strike: { enabled: intent.enabled } } };
    case 'text-color':
      return { character: { textColor: Number.parseInt(intent.color.slice(1), 16) } };
    case 'font-name':
      return { character: { fonts: { [intent.language]: { name: intent.name } } } };
    case 'patch':
      return atomicRangePatch({ kind: 'patch', patch: intent.patch });
    default:
      return atomicRangePatch(intent);
  }
}

/**
 * The formatting of chosen table cells. The dialogs for a selection of several paragraphs read and
 * change it in the same way, and the cells stay chosen after a change.
 */
export function createCellBlockFormatting(options: {
  editor: Pick<HeadlessEditor, 'getEditorState' | 'dispatchCommand'>;
  read: Parameters<typeof queryAtomicRange>[0]['read'];
  direct(): {
    hasCellBlock(): boolean;
    captureSourceTableCellBlock(purpose: 'appearance'): {
      table: Readonly<{ section: number; cells: readonly Readonly<{ listNode: number }>[] }>;
      witness: { cells: readonly Readonly<{ listNode: number }>[] };
      current(): boolean;
    } | null;
    tableCellPlace(): Place | null;
    placeCaretInCell(place: Place): boolean;
    cellBlockPlace(): CellBlockPlace | null;
    selectCellBlock(block: CellBlockPlace): boolean;
  };
  live(): boolean;
  writable(state: State): boolean;
  /** Null when changes that a dialog collects can go in at once, or why not. */
  unavailable(state: State): string | null;
  prepare(state: State): Promise<unknown>;
  status(message: string): void;
}) {
  const { editor } = options;
  return {
    capture() {
      const direct = options.direct(),
        state = editor.getEditorState();
      if (!options.live() || state.status !== 'ready' || !direct.hasCellBlock()) return null;
      const block = direct.captureSourceTableCellBlock('appearance');
      const place = direct.tableCellPlace(),
        kept = direct.cellBlockPlace();
      if (!block?.current() || !place || !kept) return null;
      const chosen = new Set(block.witness.cells.map((cell) => cell.listNode));
      const cells = block.table.cells.filter((cell) => chosen.has(cell.listNode));
      const ranges: FormatTextRangesRequest['ranges'] = cellRanges(
        state.content,
        block.table,
        cells,
      );
      // The block outlives the focus that a dialog of the document takes.
      const current = () =>
        options.live() && editor.getEditorState() === state && block.current() === true;
      const observation = rangeFormattingObservation(state.content, ranges);
      void options.prepare(state);
      const reason = () =>
        options.writable(state) ? options.unavailable(state) : 'ReadOnlyDocument';
      let used = false,
        completion: Promise<Settled> | undefined,
        settled: CommandResult | null = null;
      const request = (patch: FormattingPatch): FormatTextRangesRequest => ({
        schemaVersion: 1,
        ranges,
        patch,
        layoutToken: state.token,
        stateVersion: state.stateVersion,
      });
      const restored = () => {
        const now = options.direct();
        return now.selectCellBlock(kept) || now.placeCaretInCell(place);
      };
      const settledCurrent = () =>
        settled !== null && editor.getEditorState().stateVersion >= settled.state.stateVersion;
      return Object.freeze({
        state,
        observation,
        get reasons() {
          const why = reason();
          return Object.freeze({
            characterAvailableReason: why,
            underlineAvailableReason: why,
            strikeAvailableReason: why,
            textColorAvailableReason: why,
            fontNameAvailableReasons: Object.freeze(
              Object.fromEntries(
                FONT_LANGUAGES.map((language: import('@hwpjs/core').CharacterFontLanguage) => [
                  language,
                  why,
                ]),
              ),
            ) as Readonly<Record<import('@hwpjs/core').CharacterFontLanguage, string | null>>,
            fontNamesAvailableReason: why,
            paragraphAvailableReason: why,
            shapeAvailableReason: why,
          });
        },
        current,
        bindDialog: (element: HTMLDialogElement): boolean => element.open === true && current(),
        async queryFormatting(
          fields: readonly string[],
          character: boolean,
        ): Promise<FormattingQueryResult> {
          if (used || !current()) throw Error('UnsupportedFormattingSelection');
          return queryAtomicRange({
            read: options.read,
            // Cells without text have no letters to read, but their paragraphs count.
            selectors: cellSelectors(state.content, ranges, character),
            fields,
            token: state.token,
            revision: state.nativeHistoryRevision,
            format: (state.content as { format: 'hwp5' | 'hwpx' }).format,
            current,
          });
        },
        async prepare(intent?: SurfaceFormattingIntent): Promise<boolean> {
          if (used || !current()) return false;
          await options.prepare(state);
          if (intent && reason() !== null) return false;
          return current();
        },
        request(intent: SurfaceFormattingIntent): boolean {
          if (used || !current() || reason() !== null) return false;
          used = true;
          const patch = cellFormattingPatch(intent);
          completion = editor
            .dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, {
              ...request(patch),
              ...(intent.kind === 'patch' &&
                intent.undoWithPrevious && { undoWithPrevious: true as const }),
            })
            .then((result) => {
              settled = result;
              const done = result.status.startsWith('committed');
              const back = done ? restored() : current();
              if (done) options.status(`셀 ${cells.length}개의 서식을 바꿨습니다.`);
              return Object.freeze({ result, current: back });
            });
          completion.catch((error) => options.status(String(error)));
          return true;
        },
        settledCurrent,
        settle: (): Promise<Settled> =>
          completion ?? Promise.resolve(Object.freeze({ result: null, current: false })),
      });
    },
  };
}
