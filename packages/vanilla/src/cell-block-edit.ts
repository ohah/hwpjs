import {
  EDIT_OBJECTS_COMMAND,
  FORMAT_TEXT_RANGES_COMMAND,
  REPLACE_TEXT_RANGES_COMMAND,
  type CommandResult,
  type FormatTextRangesRequest,
  type HeadlessEditor,
  type ObjectEdit,
  type ReplaceTextRangesRequest,
} from '@hwpjs/core';
// @ts-ignore Pure text rules shared with the plain preview.
import * as cellText from '../../../web/preview/cell-block-text.mjs';
// @ts-ignore Pure unit rules shared with the plain preview.
import { sourceTextChange } from '../../../web/preview/text-offsets.mjs';
// @ts-ignore Pure rules shared with their tests.
import { blockFormulas } from '../../../web/preview/cell-block-formula.mjs';
// @ts-ignore Pure rules shared with their tests.
import { filledMatrix } from '../../../web/preview/cell-block-fill.mjs';
// @ts-ignore Pure rules shared with their tests.
import * as sizes from '../../../web/preview/source-table-resize.mjs';
// @ts-ignore Pure rules shared with their tests.
import { sourceTableBlockRectangle } from '../../../web/preview/source-table-cell-band.mjs';

type Cells = Readonly<{ row: number; column: number; listNode: number }>[];
type Table = Readonly<{ section: number; tableNode: number; rows: number; cells: Cells }>;
/** Whole columns or rows with their table, or the line beside a block. */
export interface TableResize {
  readonly axis: 'width' | 'height';
  readonly scope: 'grid' | 'fixed' | 'cells';
  /** In HWPUNIT. */
  readonly delta: number;
}
type TableResizeRequest = TableResize &
  Readonly<{ top: number; bottom: number }> &
  Readonly<Record<string, unknown>>;
export type BlockCalculation = 'SUM' | 'AVG' | 'PRODUCT';
export type TableChange =
  | 'table-divide'
  | 'table-join'
  | 'table-flip-rows'
  | 'table-flip-columns'
  | 'table-transpose';
/** What a change says when it is done, and where the cell of the caret goes. */
const tableChanges: Readonly<
  Record<
    TableChange,
    readonly [string, (row: number, column: number, rows: number, columns: number) => number[]]
  >
> = {
  'table-divide': ['표를 나눴습니다.', (row, column) => [row - 1, column]],
  'table-join': ['아래 표를 붙였습니다.', (row, column) => [row, column]],
  'table-flip-rows': ['표의 줄을 뒤집었습니다.', (row, column, rows) => [rows - 1 - row, column]],
  'table-flip-columns': [
    '표의 칸을 뒤집었습니다.',
    (row, column, _rows, columns) => [row, columns - 1 - column],
  ],
  'table-transpose': ['표의 줄과 칸을 바꿨습니다.', (row, column) => [column, row]],
};
type Place = Readonly<{ section: number; row: number; column: number }>;
export interface CellClipboardTarget {
  write?: (items: ClipboardItem[]) => Promise<void>;
  writeText?: (text: string) => Promise<void>;
}
/** What the keyboard does to chosen cells. Each change is one undo step and leaves objects alone. */
export interface CellBlockEdit {
  readonly writable: boolean;
  current(): boolean;
  copy(clipboard: CellClipboardTarget, cut?: boolean): Promise<void>;
  /** For the clipboard of a key press, which is open only during that event. */
  copyNow(data: Pick<DataTransfer, 'setData'>, cut?: boolean): void;
  clear(): void;
  paste(text: string): void;
  /** Goes on with the texts of the first cells in the empty ones behind them. */
  fill(): void;
  /** Calculations over the block in the empty cells of its last row or column. */
  calculate(name: BlockCalculation): void;
  /** The table around the caret divides above its row, takes in the next table, or turns over. */
  changeTable(change: TableChange): void;
  /** Other sizes for the cells. The block stays for the next press. */
  resize(change: TableResize): Promise<void>;
  /** The block stays, so that the next format goes to the same cells. */
  format(request: Pick<FormatTextRangesRequest, 'patch' | 'whenAll'>): void;
}
/** What a block of cells covers in its table. */
export interface CellBlockReach {
  readonly row: number;
  readonly column: number;
  readonly rowSpan: number;
  readonly columnSpan: number;
  /** The rows and columns of the whole table. */
  readonly rows: number;
  readonly columns: number;
  readonly end: Readonly<{ section: number; paragraph: number; unit: number }> | null;
  /** Where the text of each chosen cell begins, from the first cell on. */
  readonly cells: readonly Readonly<{ section: number; paragraph: number }>[];
}
export interface CellBlockPlace {
  readonly place: Place;
  readonly stage: string;
  readonly from: Readonly<{ row: number; column: number }>;
  readonly to: Readonly<{ row: number; column: number }>;
}

const refusals: Readonly<Record<string, string>> = {
  MergedTableDivision: '줄을 가로질러 합친 셀이 있어 이 자리에서 나눌 수 없습니다.',
  MissingNextTable: '바로 아래에 붙일 표가 없습니다.',
  DifferentTableColumns: '칸 수가 같은 표만 붙일 수 있습니다.',
  UnsupportedJoinedCaption: '캡션이 있는 표는 붙일 수 없습니다.',
  UnsupportedTableZones:
    '셀 영역 속성이 있는 표는 나누거나 붙이거나 뒤집을 수 없고, 한 줄의 셀만 넓힐 수도 없습니다.',
  ProtectedSourceTable: '보호된 표입니다.',
  ProtectedSourceTableSize: '크기가 고정된 표입니다.',
};
const tablesOf = (content: unknown) => (content as { tables?: Table[] } | undefined)?.tables ?? [];
const holds = (cell: any, at: { row: number; column: number }) =>
  at.row >= cell.row &&
  at.row < cell.row + cell.rowSpan &&
  at.column >= cell.column &&
  at.column < cell.column + cell.columnSpan;
/** The edits from the end of the text on, so that none moves the place of the next. */
function singleEdits(content: unknown, edits: ReplaceTextRangesRequest['edits']): ObjectEdit[] {
  const rows = (content as { paragraphs?: any[] } | undefined)?.paragraphs ?? [];
  return [...edits]
    .sort((a, b) => b.paragraph - a.paragraph || b.startUnit - a.startUnit)
    .map(({ section, paragraph, startUnit, endUnit, text }) => {
      const row = rows.find((item) => item.section === section && item.paragraph === paragraph);
      const units = sourceTextChange({ startUnit, endUnit }, row?.sourceOffsets) as {
        startUnit: number;
        endUnit: number;
      };
      return { action: 'text', section, paragraph, ...units, text };
    });
}

export function createCellBlockEditor(options: {
  editor: Pick<HeadlessEditor, 'getEditorState' | 'dispatchCommand'>;
  direct(): {
    hasCellBlock(): boolean;
    captureSourceTableCellBlock(
      purpose: 'appearance',
    ): { table: Table; witness: { cells: Cells }; current(): boolean } | null;
    tableCellPlace(): Place | null;
    placeCaretInCell(place: Place): boolean;
    cellBlockPlace(): CellBlockPlace | null;
    selectCellBlock(block: CellBlockPlace): boolean;
    whenInputSettled(run: () => Promise<void>, hold: boolean): boolean;
  };
  live(): boolean;
  writable(state: ReturnType<HeadlessEditor['getEditorState']>): boolean;
  ClipboardItem?: typeof ClipboardItem;
  /** Keeps a table whose cells are all chosen, and marks the HTML with it. */
  keepTable?(table: Table, html: string, text: string): string;
  /** Takes a kept table out of the document. Null when that is not possible. */
  removeKeptTable?(table: Table): Promise<CommandResult | null>;
  /** The heights that the cells of some rows need for their content. */
  cellHeights?(table: Table, rectangle: unknown): unknown;
  status(message: string): void;
}) {
  const { editor, status } = options;
  // Plain text has no line breaks inside a cell. The copy of this document keeps them.
  let copied: { text: string; matrix: string[][] } | null = null;
  // Presses that come while a size goes in join into the next one.
  let sizing = false,
    waiting: TableResize | null = null;

  function planResize(table: Table, request: TableResizeRequest) {
    const minimums =
      request.axis === 'height' &&
      options.cellHeights?.(table, {
        ...request,
        top: Math.max(0, request.top - 1),
        bottom: Math.min(table.rows, request.bottom + 1),
      });
    return sizes.sourceTableResizePlan(table, { ...request, minimums: minimums || [] }) as {
      cells: unknown[];
      size: unknown;
      delta: number;
    } | null;
  }
  async function resizeTable(table: Table, request: TableResizeRequest, done?: () => void) {
    const state = editor.getEditorState();
    if (!options.writable(state)) return status('읽기 전용 문서입니다.');
    try {
      const plan = planResize(table, request);
      if (!plan) return status('셀 크기를 더 바꿀 수 없습니다.');
      const { error, status: outcome } = await editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
        token: state.token,
        edits: sizes.sourceTableResizeEdits(table, plan) as ObjectEdit[],
      });
      if (!outcome.startsWith('committed') && outcome !== 'known-no-op')
        throw Error(String(error ?? outcome));
      done?.();
      status(request.axis === 'width' ? '셀 너비를 바꿨습니다.' : '셀 높이를 바꿨습니다.');
    } catch (error) {
      const name = error instanceof Error ? error.message : String(error);
      status(refusals[name] ?? `셀 크기를 바꾸지 못했습니다: ${name}`);
    }
  }
  async function resizeBlock(change: TableResize) {
    if (sizing) {
      const same = waiting?.axis === change.axis && waiting.scope === change.scope;
      waiting = same ? { ...change, delta: waiting!.delta + change.delta } : change;
      return;
    }
    sizing = true;
    try {
      for (let next: TableResize | null = change; next; next = waiting) {
        waiting = null;
        await capture()?.resize(next);
      }
    } finally {
      sizing = false;
    }
  }

  function capture(caret = false): CellBlockEdit | null {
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
    // A dialog takes the focus, and the block with it.
    const held = direct.cellBlockPlace();
    const current = () =>
      options.live() && editor.getEditorState() === state && block.current() === true;

    const run = (dispatch: () => Promise<CommandResult>, done: () => void) => {
      const guarded = async () => {
        try {
          const { error, status: outcome } = await dispatch();
          if (outcome.startsWith('committed') || outcome === 'known-no-op') done();
          else status(refusals[String(error)] ?? `셀을 바꾸지 못했습니다: ${error ?? outcome}`);
        } catch (error) {
          status(String(error));
        }
      };
      // What is typed meanwhile waits for the caret that the change leaves.
      if (!direct.whenInputSettled(guarded, true)) void guarded();
    };
    const request = {
      schemaVersion: 1 as const,
      layoutToken: state.token,
      stateVersion: state.stateVersion,
    };
    const change = (
      edits: ReplaceTextRangesRequest['edits'],
      done: string,
      joined: NonNullable<ReplaceTextRangesRequest['joined']> = [],
    ) => {
      if (!writable) return status('읽기 전용 문서입니다.');
      if (!edits.length && !joined.length) return;
      run(
        async () => {
          if (joined.length) {
            const whole = await editor.dispatchCommand(REPLACE_TEXT_RANGES_COMMAND, {
              ...request,
              edits,
              joined,
            });
            // Paragraphs that cannot join stay, and only their text goes.
            if (!edits.length || editor.getEditorState() !== state) return whole;
          }
          const result = await editor.dispatchCommand(REPLACE_TEXT_RANGES_COMMAND, {
            ...request,
            edits,
          });
          // HWP keeps such edits away from a section with fields. One after another, they go in.
          return /UnsupportedIndependentText/.test(String(result.error)) &&
            editor.getEditorState() === state
            ? editor.dispatchCommand(EDIT_OBJECTS_COMMAND, {
                token: state.token,
                edits: singleEdits(content, edits),
              })
            : result;
        },
        () => {
          const first = cells.reduce((a, b) =>
            b.row < a.row || (b.row === a.row && b.column < a.column) ? b : a,
          );
          direct.placeCaretInCell({ ...place, row: first.row, column: first.column });
          status(done);
        },
      );
    };
    const rewrite = (edits: ObjectEdit[], done: string, row: number, column = place.column) => {
      if (!writable) return status('읽기 전용 문서입니다.');
      run(
        () => editor.dispatchCommand(EDIT_OBJECTS_COMMAND, { token: state.token, edits }),
        () => {
          direct.placeCaretInCell({ ...place, row, column });
          status(done);
        },
      );
    };
    const clear = (done = '셀의 글을 지웠습니다.') => {
      const { edits, objects, joined } = cellText.clearedCells(content, table, cells);
      change(edits, objects ? `${done} 그림과 표는 남겼습니다.` : done, joined);
    };
    const take = (cut: boolean) => {
      const matrix = cellText.cellBlockMatrix(content, table, cells);
      copied = { text: cellText.tabbedText(matrix), matrix };
      const html = cellText.cellBlockHtml(content, table, cells) as string;
      const whole = cells.length === table.cells.length && (!cut || writable) && options.keepTable;
      return { text: copied.text, html: whole ? whole(table, html, copied.text) : html };
    };
    const taken = async (cut: boolean) => {
      if (!cut) return status(`셀 ${cells.length}개를 복사했습니다.`);
      // A table that is cut as a whole goes, once a copy of it is there.
      if (writable && cells.length === table.cells.length) {
        const result = await options.removeKeptTable?.(table).catch(() => null);
        if (result?.status.startsWith('committed')) return status('표를 잘라냈습니다.');
      }
      if (current()) clear('셀의 글을 잘라냈습니다.');
    };
    return Object.freeze({
      writable,
      current,
      async copy(clipboard: CellClipboardTarget, cut = false) {
        const { text, html } = take(cut);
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
        if (!cut || current()) await taken(cut);
      },
      copyNow(data: Pick<DataTransfer, 'setData'>, cut = false) {
        const { text, html } = take(cut);
        data.setData('text/plain', text);
        data.setData('text/html', html);
        void taken(cut);
      },
      clear: () => clear(),
      fill() {
        const matrix = cellText.cellBlockMatrix(content, table, cells) as string[][];
        const next = filledMatrix(matrix) as string[][] | null;
        const top = Math.min(...cells.map((cell) => cell.row)),
          left = Math.min(...cells.map((cell) => cell.column));
        const edits = next
          ? cells.flatMap((cell) => {
              const [row, column] = [cell.row - top, cell.column - left];
              return matrix[row][column].trim() === '' && next[row][column]
                ? cellText.cellTextEdits(content, table, cell, next[row][column])
                : [];
            })
          : [];
        if (!edits.length)
          return status('자동으로 채울 빈 셀이 없습니다. 첫 셀에 값을 넣고 블록을 설정하세요.');
        change(edits, '빈 셀을 자동으로 채웠습니다.');
      },
      calculate(name: BlockCalculation) {
        const formulas = blockFormulas(
          cells,
          (cell: Cells[number]) => cellText.cellText(content, table, cell),
          name,
        ) as {
          cell: Cells[number] & { paragraphs: number[] };
          expression: string;
          format: string;
          text: string;
        }[];
        if (!formulas.length)
          return status('숫자가 든 셀과 그 끝의 빈 셀을 함께 블록으로 설정하세요.');
        rewrite(
          formulas.map(({ cell, ...formula }) => ({
            action: 'insert' as const,
            section: table.section,
            paragraph: cell.paragraphs[0],
            unit: 0,
            options: { kind: 'result-field', resultField: { field: 'formula', ...formula } },
          })),
          `계산식 ${formulas.length}개를 넣었습니다.`,
          place.row,
        );
      },
      changeTable(action: TableChange) {
        if (action === 'table-divide' && place.row === 0)
          return status('둘째 줄부터 아래의 셀에 커서를 놓으세요.');
        const [done, move] = tableChanges[action];
        const columns = 1 + Math.max(...table.cells.map((cell) => cell.column));
        const [row, column] = move(place.row, place.column, table.rows, columns);
        rewrite(
          [
            {
              action: 'rewrite',
              change: action,
              section: table.section,
              node: table.tableNode,
              ...(action === 'table-divide' && { value: place.row }),
            },
          ],
          done,
          row,
          column,
        );
      },
      format({ patch, whenAll }: Pick<FormatTextRangesRequest, 'patch' | 'whenAll'>) {
        if (!writable) return status('읽기 전용 문서입니다.');
        const kept = direct.cellBlockPlace() ?? held;
        const ranges = cellText.cellRanges(content, table, cells);
        run(
          () =>
            editor.dispatchCommand(FORMAT_TEXT_RANGES_COMMAND, {
              ...request,
              ranges,
              patch,
              ...(whenAll && { whenAll }),
            }),
          () => {
            if (!kept || !direct.selectCellBlock(kept)) direct.placeCaretInCell(place);
            status(`셀 ${cells.length}개의 서식을 바꿨습니다.`);
          },
        );
      },
      resize: (change: TableResize) =>
        resizeTable(
          table,
          { ...sourceTableBlockRectangle(table, block.witness), ...change },
          () => {
            // The columns may be counted anew, but the cells keep their order.
            const after = editor.getEditorState().content as typeof content;
            const cellsAfter = tablesOf(after)[tablesOf(content).indexOf(table)]?.cells ?? [];
            const moved = <T extends { row: number; column: number }>(at: T): T => {
              const next = cellsAfter[table.cells.findIndex((cell) => holds(cell, at))];
              return next ? { ...at, row: next.row, column: next.column } : at;
            };
            const kept = held && { ...held, from: moved(held.from), to: moved(held.to) };
            if (!kept || !direct.selectCellBlock({ ...kept, place: moved(held.place) }))
              direct.placeCaretInCell(moved(place));
          },
        ),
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
    /** The table around the caret or the block. */
    captureTable: () => capture(true),
    resizeBlock,
    /** Whether a size still goes in, and the keys for the next one with it. */
    sizing: () => sizing,
    planResize,
    resizeTable: (table: Table, request: TableResizeRequest) => {
      const direct = options.direct(),
        held = direct.cellBlockPlace();
      return resizeTable(table, request, () => held && direct.selectCellBlock(held));
    },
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
