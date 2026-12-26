import { REPLACE_TEXT_RANGES_COMMAND, type HeadlessEditor } from '@hwpjs/core';
// @ts-ignore Pure text rules shared with the plain preview.
import * as cellText from '../../../web/preview/cell-block-text.mjs';

type Cells = Readonly<{ row: number; column: number; listNode: number }>[];
type Table = Readonly<{ section: number; cells: Cells }>;
type Place = Readonly<{ section: number; row: number; column: number }>;
export interface CellBlockClipboardTarget {
  write?: (items: ClipboardItem[]) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}
/** The text of the chosen cells. A change is one undo step and leaves pictures and tables alone. */
export interface CellBlockClipboard {
  readonly writable: boolean;
  current(): boolean;
  copy(clipboard: CellBlockClipboardTarget, cut?: boolean): Promise<void>;
  /** For the clipboard of a key press, which is open only during that event. */
  copyNow(data: Pick<DataTransfer, 'setData'>, cut?: boolean): void;
  clear(): void;
  paste(text: string): void;
}

export function createCellBlockClipboard(options: {
  editor: Pick<HeadlessEditor, 'getEditorState' | 'dispatchCommand'>;
  direct(): {
    hasCellBlock(): boolean;
    captureSourceTableCellBlock(
      purpose: 'appearance',
    ): { table: Table; witness: { cells: Cells }; current(): boolean } | null;
    tableCellPlace(): Place | null;
    placeCaretInCell(place: Place): boolean;
    whenInputSettled(run: () => Promise<void>, hold: boolean): boolean;
  };
  live(): boolean;
  writable(state: ReturnType<HeadlessEditor['getEditorState']>): boolean;
  ClipboardItem?: typeof ClipboardItem;
  status(message: string): void;
}) {
  const { editor, status } = options;
  // Plain text has no line breaks inside a cell. The copy of this document keeps them.
  let copied: { text: string; matrix: string[][] } | null = null;

  function capture(caret = false): CellBlockClipboard | null {
    const direct = options.direct(),
      state = editor.getEditorState();
    if (!options.live() || state.status !== 'ready' || (!caret && !direct.hasCellBlock()))
      return null;
    const block = direct.captureSourceTableCellBlock('appearance');
    const place = direct.tableCellPlace();
    if (!block?.current() || !place) return null;
    const { table } = block,
      { content } = state;
    const chosen = new Set(block.witness.cells.map((cell) => cell.listNode));
    const cells = table.cells.filter((cell) => chosen.has(cell.listNode));
    const writable = options.writable(state);
    const current = () =>
      options.live() && editor.getEditorState() === state && block.current() === true;

    const change = (edits: unknown[], done: string) => {
      if (!writable) return status('읽기 전용 문서입니다.');
      if (!edits.length) return;
      const run = async () => {
        const { error, status: outcome } = await editor.dispatchCommand(
          REPLACE_TEXT_RANGES_COMMAND,
          {
            schemaVersion: 1,
            edits: edits as never,
            layoutToken: state.token,
            stateVersion: state.stateVersion,
          },
        );
        if (outcome.startsWith('committed') || outcome === 'known-no-op') {
          const first = cells.reduce((a, b) =>
            b.row < a.row || (b.row === a.row && b.column < a.column) ? b : a,
          );
          direct.placeCaretInCell({ ...place, row: first.row, column: first.column });
          status(done);
        } else status(`셀의 글을 바꾸지 못했습니다: ${error ?? outcome}`);
      };
      const guarded = () => run().catch((error) => status(String(error)));
      if (!direct.whenInputSettled(guarded, true)) void guarded();
    };
    const clear = (done = '셀의 글을 지웠습니다.') => {
      const { edits, objects } = cellText.clearedCells(content, table, cells);
      change(edits, objects ? `${done} 그림과 표는 남겼습니다.` : done);
    };
    const take = () => {
      const matrix = cellText.cellBlockMatrix(content, table, cells);
      copied = { text: cellText.tabbedText(matrix), matrix };
      return { text: copied.text, html: cellText.cellBlockHtml(content, table, cells) as string };
    };
    const taken = (cut: boolean) =>
      cut ? clear('셀의 글을 잘라냈습니다.') : status(`셀 ${cells.length}개를 복사했습니다.`);
    return Object.freeze({
      writable,
      current,
      async copy(clipboard: CellBlockClipboardTarget, cut = false) {
        const { text, html } = take();
        const Item = options.ClipboardItem;
        if (clipboard.write && Item)
          await clipboard.write([
            new Item({
              'text/plain': new Blob([text], { type: 'text/plain' }),
              'text/html': new Blob([html], { type: 'text/html' }),
            }),
          ]);
        else if (clipboard.writeText) await clipboard.writeText(text);
        else throw Error('ClipboardWriteUnavailable');
        if (!cut || current()) taken(cut);
      },
      copyNow(data: Pick<DataTransfer, 'setData'>, cut = false) {
        const { text, html } = take();
        data.setData('text/plain', text);
        data.setData('text/html', html);
        taken(cut);
      },
      clear: () => clear(),
      paste(text: string) {
        const matrix = text === copied?.text ? copied.matrix : cellText.parseTabbedText(text);
        const { edits, left } = cellText.filledCells(content, table, cells, matrix);
        change(
          edits,
          left ? `셀에 붙여넣었습니다. 표 밖의 ${left}칸은 뺐습니다.` : '셀에 붙여넣었습니다.',
        );
      },
    });
  }
  return {
    capture: () => capture(),
    /** Cells copied here go back into cells, also when only the caret is in one. */
    paste(text: string): boolean {
      const own =
        text === copied?.text && (copied.matrix.length > 1 || copied.matrix[0].length > 1);
      const target = capture(own);
      target?.paste(text);
      return target !== null;
    },
  };
}
