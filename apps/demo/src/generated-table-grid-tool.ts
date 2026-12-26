import type { EditorState } from '@hwpjs/core';
import type { ContextTarget } from './context-menu.ts';
import {
  generatedTableGridCommands,
  generatedTableGridReason,
  tableGridIntent,
  type GeneratedTableGridCommand,
  type GeneratedTableGridPort,
} from './generated-table-grid-port.ts';

type CellPlace = Readonly<{
  row: number;
  column: number;
  rowSpan?: number;
  columnSpan?: number;
}>;
const done = {
  'insert-row': '행을 넣었습니다.',
  'delete-row': '행을 지웠습니다.',
  'insert-column': '열을 넣었습니다.',
  'delete-column': '열을 지웠습니다.',
  'insert-row-before': '행을 넣었습니다.',
  'insert-column-before': '열을 넣었습니다.',
} as const;

export function createGeneratedTableGridTool<
  Capture extends { readonly state: EditorState },
>(options: {
  root?: HTMLElement;
  port: {
    capture(): Capture;
    apply(
      lease: Capture,
      command: GeneratedTableGridCommand,
      undoWithPrevious?: boolean,
    ): ReturnType<GeneratedTableGridPort['apply']>;
    ready?(): boolean;
    presentation: GeneratedTableGridPort['presentation'];
    contextTarget(): ContextTarget | null;
    reason?(code: string): string;
    dispose(): void;
  };
  /** The cell with the caret. Without it the user chooses a cell again after each change. */
  caret?: {
    capture(): CellPlace | null;
    place(cell: CellPlace): boolean;
  };
  /** The rows and columns that chosen cells cover. Null without a block of cells. */
  block?():
    | (CellPlace & { rowSpan: number; columnSpan: number; rows: number; columns: number })
    | null;
  /** What takes the edit just made back, for when a later line is refused. */
  takesBack?(): () => Promise<boolean>;
  /** Takes the table itself away when every row or column of it is chosen. */
  removeTable?(): void | Promise<void>;
  onStatus: (message: string) => void;
  onPresentationChange: () => void;
}) {
  let pending = false,
    disposed = false;
  const events = new AbortController();
  let refreshQueued = false;
  const refresh = () => {
    if (disposed || refreshQueued) return;
    refreshQueued = true;
    // Canvas owns local selection; Core null→null need not publish a new state.
    // Run after the Canvas handler, with no selection copying or synthetic target.
    queueMicrotask(() => {
      refreshQueued = false;
      if (!disposed) options.onPresentationChange();
    });
  };
  for (const type of [
    'pointerup',
    'keydown',
    'keyup',
    'input',
    'compositionstart',
    'compositionend',
  ])
    options.root?.addEventListener(type, refresh, { capture: true, signal: events.signal });
  /** A caret that has just been placed shows in the state a little later. */
  const caretInState = async () => {
    for (let turn = 0; turn < 60 && !disposed; turn++) {
      if (options.port.ready?.() !== false) return true;
      await new Promise((resolve) => setTimeout(resolve, 16));
    }
    return false;
  };
  return {
    presentation: () => options.port.presentation(),
    contextTarget: () => options.port.contextTarget(),
    handles: (command: string): command is GeneratedTableGridCommand =>
      generatedTableGridCommands.includes(command as GeneratedTableGridCommand),
    /** One line for each that the chosen cells cover. A single undo takes them all back. */
    async executeBlock(command: GeneratedTableGridCommand): Promise<void> {
      const block = options.block?.(),
        cell = options.caret?.capture();
      if (!block || !cell || disposed || pending) return;
      const { action } = tableGridIntent(command, cell);
      const byRow = action.includes('-row'),
        lines = byRow ? block.rowSpan : block.columnSpan,
        first = byRow ? block.row : block.column;
      if (action.startsWith('delete') && lines === (byRow ? block.rows : block.columns)) {
        await options.removeTable?.();
        return;
      }
      const at = (line: number) => ({
        ...cell,
        row: block.row,
        column: block.column,
        ...(byRow ? { row: line } : { column: line }),
      });
      let undoLines: (() => Promise<boolean>) | undefined;
      for (let done = 0; done < lines; done++) {
        // The new lines go before the block or behind it, and what goes away is always at its start.
        const line = action.endsWith('-before')
          ? first + done
          : action.startsWith('insert')
            ? first + lines - 1
            : first;
        if (!options.caret!.place(at(line)) || !(await caretInState())) {
          await undoLines?.();
          options.onStatus('표의 행·열을 변경하지 못했습니다. 셀을 다시 선택하세요.');
          return;
        }
        if (!(await this.execute(command, false, done > 0))) {
          await undoLines?.();
          return;
        }
        undoLines = options.takesBack?.();
      }
      const name = byRow ? '행' : '열';
      options.onStatus(
        `${name} ${lines}개를 ${action.startsWith('insert') ? '넣었습니다' : '지웠습니다'}.`,
      );
    },
    /** Resolves to whether the table changed and the caret is in the new or the nearest cell. */
    async execute(
      command: GeneratedTableGridCommand,
      fromFirstColumn = false,
      undoWithPrevious = false,
    ): Promise<boolean> {
      if (disposed || pending) return false;
      const lease = options.port.capture();
      const cell = options.caret?.capture() ?? null;
      pending = true;
      // apply synchronously admits and sets the port pending before shell refresh.
      const operation = undoWithPrevious
        ? options.port.apply(lease, command, true)
        : options.port.apply(lease, command);
      options.onPresentationChange();
      try {
        const result = await operation;
        const now = options.port.capture().state;
        if (
          disposed ||
          now.editorId !== lease.state.editorId ||
          now.documentId !== lease.state.documentId ||
          now.generation !== lease.state.generation
        )
          return false;
        if (result.status === 'committed-with-snapshot' && cell) {
          const { action, index } = tableGridIntent(command, cell);
          const place = action.includes('-row')
            ? { ...cell, row: index, ...(fromFirstColumn ? { column: 0 } : {}) }
            : { ...cell, column: index };
          if (options.caret!.place(place)) {
            options.onStatus(done[action]);
            return true;
          }
        }
        options.onStatus(
          result.status === 'committed-with-snapshot'
            ? '표의 행·열을 변경했습니다. 셀을 다시 선택하세요.'
            : result.status.startsWith('committed')
              ? '변경은 반영됐지만 표시 확인이 필요합니다. 다시 적용하지 마세요.'
              : result.status === 'known-no-op'
                ? '표의 행·열 변경이 없습니다.'
                : (options.port.reason ?? generatedTableGridReason)(
                    typeof result.error === 'string' ? result.error : 'Failed',
                  ),
        );
      } catch {
        const now = options.port.capture().state;
        if (
          !disposed &&
          now.documentId === lease.state.documentId &&
          now.generation === lease.state.generation
        )
          options.onStatus(
            '접수된 표 변경 결과가 불확실합니다. 문서를 확인하고 다시 적용하지 마세요.',
          );
      } finally {
        pending = false;
        if (!disposed) options.onPresentationChange();
      }
      return false;
    },
    dispose() {
      disposed = true;
      events.abort();
      options.port.dispose();
    },
  };
}
