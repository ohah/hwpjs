import { createdDiagonalObservation } from './created-cell-diagonal-view.ts';
import type {
  CellInsetsPatch,
  CellInsetsValue,
  HeadlessEditor,
  OriginalTableDefaultInsetsPatch,
} from '@hwpjs/core';
import {
  createCreatedCellPropertiesPort,
  type CreatedCellPropertiesHost,
} from './created-cell-properties-port.ts';
import { createCreatedCellPropertiesView } from './created-cell-properties-view.ts';
type PropertiesPort = ReturnType<typeof createCreatedCellPropertiesPort>;
type PropertiesCapture = ReturnType<PropertiesPort['capture']>;
export type CreatedCellInsetsObservation = Readonly<{
  observation: CellInsetsValue;
  expected: Readonly<{ useCell: boolean; cell: readonly [number, number, number, number] }>;
  writable: boolean;
}>;
type TableDefaultInsetsCapture = Readonly<{
  margins: CellInsetsValue['effective'];
  writable: boolean;
}>;
type InsetsPort = {
  readTableDefaults?(capture: PropertiesCapture): Promise<TableDefaultInsetsCapture | null>;
  applyTableDefaults?(
    capture: PropertiesCapture,
    tableDefaults: TableDefaultInsetsCapture,
    patch: OriginalTableDefaultInsetsPatch,
  ): ReturnType<PropertiesPort['apply']>;
  readInsets?(capture: PropertiesCapture): Promise<CreatedCellInsetsObservation | null>;
  applyInsets?(
    capture: PropertiesCapture,
    inset: CreatedCellInsetsObservation,
    patch: CellInsetsPatch,
  ): ReturnType<PropertiesPort['apply']>;
};
/** Generated owners never enter the original-cell controller's three-node comparison. */
export function createCreatedCellPropertiesTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  getHost(): CreatedCellPropertiesHost | undefined;
  onStatus(value: string): void;
  onClose(): void;
}) {
  const port: PropertiesPort & InsetsPort = createCreatedCellPropertiesPort(
    options.editor,
    options.getHost,
  );
  let view: ReturnType<typeof createCreatedCellPropertiesView> | undefined,
    selected: ReturnType<typeof port.capture> | undefined;
  let pending = false,
    disposed = false,
    epoch = 0;
  const close = () => {
    epoch++;
    view?.destroy();
    view = undefined;
    selected = undefined;
  };
  const unsubscribe = options.editor.registerStateListener(() => {
    if (view && selected && !port.isCurrent(selected)) view.setStale();
  });
  return {
    presentation() {
      try {
        port.capture();
        const enabled = !pending && !disposed;
        return { enabled, surfaceSelection: enabled };
      } catch {
        return { enabled: false, reason: '생성 표의 현재 셀을 선택하세요.' };
      }
    },
    open() {
      if (disposed || pending) return;
      if (view) {
        view.focus();
        return;
      }
      if (options.root.querySelector('dialog:modal')) return;
      let captured: ReturnType<typeof port.capture>;
      try {
        captured = port.capture();
      } catch {
        options.onStatus('생성 표 셀을 다시 선택하세요.');
        return;
      }
      selected = captured;
      const ticket = ++epoch;
      const available =
        (captured.state.capabilities as any)?.createdCellPropertiesAvailable === true &&
        (captured.state.content as any)?.createdCellPropertiesAvailable === true;
      const diagonalAvailable =
        available &&
        (captured.state.capabilities as { createdCellDiagonalAvailable?: boolean } | undefined)
          ?.createdCellDiagonalAvailable === true &&
        (captured.state.content as { createdCellDiagonalAvailable?: boolean } | undefined)
          ?.createdCellDiagonalAvailable === true;
      const diagonal = diagonalAvailable
        ? (() => {
            const content = captured.state.content as {
              createdTables?: readonly {
                section: number;
                identity: string;
                cells: readonly { row: number; column: number; createdCellAppearance?: unknown }[];
              }[];
            };
            const table = content.createdTables?.find(
              (table) => table.section === captured.section && table.identity === captured.identity,
            );
            const cell = table?.cells.find(
              (cell) => cell.row === captured.row && cell.column === captured.column,
            );
            return { observation: createdDiagonalObservation(cell?.createdCellAppearance) };
          })()
        : undefined;
      const mount = (
        inset?: CreatedCellInsetsObservation,
        tableDefaults?: TableDefaultInsetsCapture,
      ) => {
        if (
          disposed ||
          selected !== captured ||
          ticket !== epoch ||
          !port.isCurrent(captured) ||
          options.root.querySelector('dialog:modal')
        )
          return;
        view = createCreatedCellPropertiesView(
          options.root,
          captured.expected,
          {
            dismiss() {
              close();
              options.onClose();
            },
            async apply(patch) {
              if (pending || ticket !== epoch || selected !== captured || !view) return;
              let submit;
              if ('tableDefaults' in patch) {
                const applyTableDefaults = port.applyTableDefaults;
                if (!tableDefaults?.writable || !applyTableDefaults || !port.isCurrent(captured))
                  return;
                submit = () =>
                  applyTableDefaults.call(port, captured, tableDefaults, patch.tableDefaults);
              } else if ('insets' in patch) {
                const applyInsets = port.applyInsets;
                if (!inset?.writable || !applyInsets || !port.isCurrent(captured)) return;
                submit = () => applyInsets.call(port, captured, inset, patch.insets);
              } else submit = () => port.apply(captured, patch);
              pending = true;
              view.setBusy(true);
              try {
                const result = await submit();
                if (disposed || ticket !== epoch) return;
                if (result.status === 'known-no-op' || result.status.startsWith('committed')) {
                  close();
                  options.onStatus(
                    result.status === 'committed-refresh-required'
                      ? '셀 변경이 반영됐습니다. 표시를 확인한 뒤 계속하세요.'
                      : '셀 속성 요청을 처리했습니다.',
                  );
                } else
                  view?.setStatus(
                    'error' in result ? String(result.error) : '셀 속성을 적용하지 못했습니다.',
                  );
              } catch (cause) {
                if (!disposed && ticket === epoch)
                  view?.setStatus(
                    cause instanceof Error
                      ? cause.message
                      : '결과를 확인한 뒤 계속하세요. 같은 요청을 다시 적용하지 마세요.',
                  );
              } finally {
                pending = false;
                if (!disposed && ticket === epoch) view?.setBusy(false);
              }
            },
          },
          available
            ? null
            : '현재 엔진에는 생성 셀 크기·테두리·채우기 쓰기가 아직 연결되지 않았습니다.',
          {
            value: captured.verticalAlignment,
            writable:
              available &&
              (captured.state.capabilities as any)?.createdCellVerticalAlignmentAvailable ===
                true &&
              (captured.state.content as any)?.createdCellVerticalAlignmentAvailable === true,
          },
          inset
            ? { observation: inset.observation, writable: inset.writable && !!port.applyInsets }
            : undefined,
          diagonal,
          tableDefaults
            ? {
                margins: tableDefaults.margins,
                writable: tableDefaults.writable && !!port.applyTableDefaults,
              }
            : undefined,
        );
        if (!port.bindDialog(captured, view.element)) {
          close();
          options.onStatus(
            '생성 셀의 대화상자 소유권을 확인하지 못했습니다. 셀을 다시 선택하세요.',
          );
        }
      };
      const content = captured.state.content as
        | { createdCellInsetsAvailable?: boolean }
        | undefined;
      const insetsRead =
        content?.createdCellInsetsAvailable === true
          ? port.readInsets?.(captured).catch(() => null)
          : undefined;
      const tableDefaultsRead = port.readTableDefaults?.(captured).catch(() => null);
      if (insetsRead || tableDefaultsRead) {
        pending = true;
        void Promise.all([insetsRead, tableDefaultsRead]).then(([inset, tableDefaults]) => {
          pending = false;
          mount(inset ?? undefined, tableDefaults ?? undefined);
        });
      } else mount();
    },
    dispose() {
      disposed = true;
      unsubscribe();
      close();
      port.dispose();
    },
  };
}
