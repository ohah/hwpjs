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
    ): ReturnType<GeneratedTableGridPort['apply']>;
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
  return {
    presentation: () => options.port.presentation(),
    contextTarget: () => options.port.contextTarget(),
    handles: (command: string): command is GeneratedTableGridCommand =>
      generatedTableGridCommands.includes(command as GeneratedTableGridCommand),
    /** Resolves to whether the table changed and the caret is in the new or the nearest cell. */
    async execute(command: GeneratedTableGridCommand, fromFirstColumn = false): Promise<boolean> {
      if (disposed || pending) return false;
      const lease = options.port.capture();
      const cell = options.caret?.capture() ?? null;
      pending = true;
      // apply synchronously admits and sets the port pending before shell refresh.
      const operation = options.port.apply(lease, command);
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
