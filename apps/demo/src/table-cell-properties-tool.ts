import type {
  CellInsetsPatch,
  createHwpxTableCaptionSideEditor,
  createHwpxTableCaptionLateralEditor,
  HeadlessEditor,
  HwpxTableCaptionSide,
  TableCaptionLateral,
  OriginalCellAlignment,
} from '@hwpjs/core';
import {
  createTableCellPropertiesPort,
  tableCellReason,
  type TableCellCore,
  type TableCellPropertiesPort,
  type TableCellCapture,
  type TableCellDraft,
  type TableDefaultInsetsPatch,
  type TableCaptionPosition,
} from './table-cell-properties-port.ts';
import {
  createTableCellPropertiesView,
  type TableCellPropertiesView,
} from './table-cell-properties-view.ts';

type CaptionSideEditor = ReturnType<typeof createHwpxTableCaptionSideEditor>;
type CaptionLateralEditor = ReturnType<typeof createHwpxTableCaptionLateralEditor>;
type CaptionSideLease = Readonly<{
  side: TableCaptionPosition;
  accepts(side: TableCaptionPosition): boolean;
  current(): boolean;
  apply(side: TableCaptionPosition): ReturnType<CaptionSideEditor['apply']>;
  release(): Promise<unknown>;
}>;
type CaptionEditor<Side, Capture> = {
  current(capture: Capture): boolean;
  apply(
    capture: Capture,
    change: { expected: Side; side: Side },
  ): ReturnType<CaptionSideEditor['apply']>;
  release(capture: Capture): Promise<unknown>;
};
function bindCaptionLease<
  Side extends TableCaptionPosition,
  Capture extends { readonly side: Side },
>(
  editor: CaptionEditor<Side, Capture>,
  capture: Capture,
  accepts: (side: TableCaptionPosition) => side is Side,
): CaptionSideLease {
  return {
    side: capture.side,
    accepts,
    current: () => editor.current(capture),
    apply(side) {
      if (!accepts(side)) throw Error('InvalidTableCaptionAxis');
      return editor.apply(capture, { expected: capture.side, side });
    },
    release: () => editor.release(capture),
  };
}
const verticalCaption = (side: TableCaptionPosition): side is HwpxTableCaptionSide =>
  side === 'top' || side === 'bottom';
const lateralCaption = (side: TableCaptionPosition): side is TableCaptionLateral =>
  side === 'left' || side === 'right';

export function createTableCellPropertiesController(options: {
  root: HTMLElement;
  port: TableCellPropertiesPort;
  captionSideEditors?: Partial<Record<'hwp5' | 'hwpx', CaptionSideEditor>>;
  captionLateralEditors?: Partial<Record<'hwp5' | 'hwpx', CaptionLateralEditor>>;
  onStatus: (value: string) => void;
  onClose: () => void;
  onPresentationChange?: () => void;
  onAppearance?: () => void;
  appearanceAvailable?: () => boolean;
  createView?: typeof createTableCellPropertiesView;
}) {
  let disposed = false,
    opening = false,
    pending = false,
    epoch = 0;
  type VerticalCapture = Extract<
    Awaited<ReturnType<TableCellPropertiesPort['captureVerticalAlignment']>>,
    { state: 'available' }
  >['capture'];
  type BlockCapture = Extract<
    Awaited<ReturnType<TableCellPropertiesPort['readAlignmentBlock']>>,
    { state: 'available' }
  >['capture'];
  type InsetsRead = Awaited<ReturnType<TableCellPropertiesPort['captureInsets']>>;
  type InsetsCapture = Extract<InsetsRead, { state: 'available' }>['capture'];
  type TableInsetsRead = Awaited<ReturnType<TableCellPropertiesPort['captureTableDefaultInsets']>>;
  type TableInsetsCapture = Extract<TableInsetsRead, { state: 'available' }>['capture'];
  let captionCaptured: CaptionSideLease | undefined;
  const releaseCaption = (lease: CaptionSideLease) => {
    void lease.release().catch(() => {});
  };
  let tableInsetsCaptured: TableInsetsCapture | undefined;
  let insetsCaptured: InsetsCapture | undefined;
  let view: TableCellPropertiesView | undefined,
    captured: TableCellCapture | undefined,
    verticalCaptured: VerticalCapture | BlockCapture | undefined;
  const sameDocument = (a: TableCellCapture, b: TableCellCapture) =>
    a.state.editorId === b.state.editorId &&
    a.state.documentId === b.state.documentId &&
    a.state.generation === b.state.generation;
  function close(restore: boolean) {
    const old = view,
      lease = captured,
      closing = ++epoch;
    view = undefined;
    captured = undefined;
    verticalCaptured = undefined;
    insetsCaptured = undefined;
    tableInsetsCaptured = undefined;
    if (captionCaptured) releaseCaption(captionCaptured);
    captionCaptured = undefined;
    opening = false;
    try {
      old?.destroy();
    } finally {
      options.onPresentationChange?.();
      if (
        restore &&
        !disposed &&
        old &&
        lease &&
        closing === epoch &&
        options.port.capture().state === lease.state
      )
        options.onClose();
    }
  }
  async function submit(
    draft:
      | TableCellDraft
      | { verticalAlignment: OriginalCellAlignment }
      | { insets: CellInsetsPatch }
      | { tableDefaultInsets: TableDefaultInsetsPatch }
      | { captionSide: TableCaptionPosition },
  ) {
    if (disposed || pending || !view || !captured) return;
    const caption = 'captionSide' in draft;
    const captionLease = captionCaptured;
    if (caption && (!captionLease?.current() || !captionLease.accepts(draft.captionSide))) return;
    const tableInsets = 'tableDefaultInsets' in draft;
    const tableInsetLease = tableInsetsCaptured;
    if (tableInsets && !tableInsetLease) return;
    const insets = 'insets' in draft;
    const insetLease = insetsCaptured;
    if (insets && !insetLease) return;
    const alignment = 'verticalAlignment' in draft;
    const verticalLease = verticalCaptured;
    if (alignment && !verticalLease) return;
    const lease = captured,
      ticket = epoch,
      currentView = view;
    pending = true;
    currentView.setBusy(true);
    options.onPresentationChange?.();
    try {
      const result = caption
        ? await captionLease!.apply(draft.captionSide)
        : tableInsets
          ? await options.port.applyTableDefaultInsets(tableInsetLease!, draft.tableDefaultInsets)
          : insets
            ? await options.port.applyInsets(insetLease!, draft.insets)
            : alignment
              ? await options.port.applyVerticalAlignment(verticalLease!, draft.verticalAlignment)
              : await options.port.apply(lease, draft);
      if (disposed || ticket !== epoch || !sameDocument(lease, options.port.capture())) return;
      const status = 'status' in result && typeof result.status === 'string' ? result.status : '';
      if (status.startsWith('committed')) {
        const block = verticalLease && 'cellCount' in verticalLease;
        const restored = block ? false : await options.port.restoreSelection(lease, result);
        if (disposed || ticket !== epoch || !sameDocument(lease, options.port.capture())) return;
        close(false);
        const completed = epoch;
        options.onStatus(
          status === 'committed-with-snapshot'
            ? (caption
                ? '표 캡션 위치를 적용했습니다.'
                : tableInsets
                  ? '표 기본 안쪽 여백을 적용했습니다.'
                  : insets
                    ? '셀 안쪽 여백을 적용했습니다.'
                    : alignment
                      ? '셀 세로 정렬을 적용했습니다.'
                      : '셀 크기를 적용했습니다.') +
                (restored || block ? '' : ' 커서 위치를 다시 선택해주세요.')
            : (caption
                ? '표 캡션 위치는'
                : tableInsets
                  ? '표 기본 안쪽 여백은'
                  : insets
                    ? '안쪽 여백은'
                    : alignment
                      ? '정렬은'
                      : '크기는') + ' 반영됐지만 표시 확인이 필요합니다. 다시 적용하지 마세요.',
        );
        if (
          restored &&
          !disposed &&
          completed === epoch &&
          !view &&
          sameDocument(lease, options.port.capture()) &&
          options.port.capture().state.status === 'ready'
        )
          options.onClose();
      } else if (status === 'known-no-op') close(true);
      else if (caption || alignment || insets || tableInsets) {
        // The retained Native alignment lease is single-use even on refusal.
        close(false);
        options.onStatus(
          caption
            ? '표 캡션 위치를 적용하지 못했습니다. 표 속성을 다시 열어주세요.'
            : tableInsets
              ? '표 기본 안쪽 여백을 적용하지 못했습니다. 표를 확인하고 속성을 다시 열어주세요.'
              : '셀 변경을 적용하지 못했습니다. 셀을 확인하고 속성을 다시 열어주세요.',
        );
      } else
        currentView.setStatus(
          'error' in result && typeof result.error === 'string'
            ? tableCellReason(result.error)
            : '셀 크기를 적용하지 못했습니다.',
        );
    } catch {
      if (!disposed && ticket === epoch && sameDocument(lease, options.port.capture())) {
        close(false);
        options.onStatus(
          '접수된 셀 변경 결과가 불확실합니다. 문서를 확인하고 다시 적용하지 마세요.',
        );
      }
    } finally {
      pending = false;
      if (!disposed) {
        if (ticket === epoch) view?.setBusy(false);
        options.onPresentationChange?.();
      }
    }
  }
  const unsubscribe = options.port.subscribe(() => {
    if (!view || !captured) return;
    const now = options.port.capture();
    if (!sameDocument(captured, now) || ['empty', 'loading', 'disposed'].includes(now.state.status))
      close(false);
    else if (!pending && now.state !== captured.state)
      view.setStale('선택 또는 문서 상태가 바뀌었습니다. 창을 다시 열어주세요.');
  });
  return {
    presentation: () => options.port.presentation(),
    open() {
      if (disposed || pending || opening) return;
      if (view) {
        view.focus();
        return;
      }
      if (options.root.querySelector('dialog:modal')) {
        options.onStatus('열린 대화상자를 먼저 닫아주세요.');
        return;
      }
      const lease = options.port.capture();
      const selection = options.port.captureAlignmentBlockSelection();
      if (selection) {
        captured = lease;
        const ticket = ++epoch;
        opening = true;
        void options.port
          .readAlignmentBlock(selection)
          .then((read) => {
            if (disposed || ticket !== epoch) return;
            if (read.state !== 'available' || !selection.current()) {
              close(false);
              options.onStatus('선택한 셀의 세로 정렬을 변경할 수 없습니다.');
              return;
            }
            const block = read.capture;
            verticalCaptured = block;
            let bound = false;
            view = (options.createView ?? createTableCellPropertiesView)(options.root, lease, {
              apply() {},
              dismiss: () => close(true),
              verticalAlignment: {
                value: block.value,
                cellCount: block.cellCount,
                prepareDialog(element) {
                  if (!selection.prepareDialog(element))
                    throw Error('StaleOriginalCellAlignmentBlock');
                },
                bindDialog(element) {
                  bound = options.port.bindVerticalAlignmentDialog(block, element);
                  return bound;
                },
                apply(value) {
                  if (bound) void submit({ verticalAlignment: value });
                },
              },
            });
            opening = false;
          })
          .catch(() => {
            if (!disposed && ticket === epoch) {
              close(false);
              options.onStatus('선택한 셀의 속성을 다시 열어주세요.');
            }
          });
        return;
      }
      if (lease.reason || !lease.cell) {
        options.onStatus(lease.reason ? tableCellReason(lease.reason) : '표 셀을 선택하세요.');
        return;
      }
      captured = lease;
      const ticket = ++epoch;
      const propertiesSelection = options.port.capturePropertiesSelection?.();
      const mount = (
        vertical?: VerticalCapture,
        insets?: InsetsRead,
        tableInsets?: TableInsetsRead,
        captionLease?: CaptionSideLease,
      ) => {
        if (disposed || ticket !== epoch || !options.port.isCurrent(lease)) {
          if (captionLease) releaseCaption(captionLease);
          if (ticket === epoch) close(false);
          return;
        }
        captionCaptured = captionLease;
        const selector = vertical?.selector;
        verticalCaptured =
          vertical &&
          vertical.state === lease.state &&
          selector?.section === lease.cell?.section &&
          selector?.tableNode === lease.cell?.tableNode &&
          selector?.listNode === lease.cell?.listNode &&
          selector?.paragraph === lease.target?.paragraph &&
          (vertical.value === null || ['TOP', 'CENTER', 'BOTTOM'].includes(vertical.value))
            ? vertical
            : undefined;
        insetsCaptured = insets?.state === 'available' ? insets.capture : undefined;
        tableInsetsCaptured = tableInsets?.state === 'available' ? tableInsets.capture : undefined;
        const tableMargins =
          tableInsets?.state === 'available'
            ? tableInsets.capture.observation.margins
            : tableInsets?.state === 'readonly'
              ? tableInsets.observation.margins
              : undefined;
        let bound = false;
        let boundElement: HTMLDialogElement | undefined;
        const bindOnce = (element: HTMLDialogElement, bind: () => boolean) => {
          if (boundElement) return boundElement === element && bound;
          bound = bind();
          if (bound) boundElement = element;
          return bound;
        };
        view = (options.createView ?? createTableCellPropertiesView)(options.root, lease, {
          captionSide: captionCaptured
            ? {
                value: captionCaptured.side,
                bindDialog: (element) =>
                  !!captionCaptured &&
                  !!propertiesSelection &&
                  bindOnce(element, () => propertiesSelection.bindDialog(element)),
                apply: (value) => {
                  if (bound && captionCaptured && propertiesSelection?.current())
                    void submit({ captionSide: value });
                },
              }
            : undefined,
          tableDefaultInsets: tableMargins
            ? {
                margins: tableMargins,
                bindDialog: (element) =>
                  !!tableInsetsCaptured &&
                  bindOnce(element, () =>
                    options.port.bindTableDefaultInsetsDialog(tableInsetsCaptured!, element),
                  ),
                apply: (patch) => {
                  if (bound && tableInsetsCaptured) void submit({ tableDefaultInsets: patch });
                },
              }
            : undefined,
          insets: {
            observation:
              insets?.state === 'available'
                ? insets.capture.observation
                : insets?.state === 'readonly'
                  ? insets.observation
                  : undefined,
            editable: !!insetsCaptured,
            bindDialog: (element) =>
              !!insetsCaptured &&
              bindOnce(element, () => options.port.bindInsetsDialog(insetsCaptured!, element)),
            apply: (patch) => {
              if (bound && insetsCaptured) void submit({ insets: patch });
            },
          },
          verticalAlignment: verticalCaptured
            ? {
                value: verticalCaptured.value,
                bindDialog: (element) => {
                  bound = bindOnce(element, () =>
                    options.port.bindVerticalAlignmentDialog(verticalCaptured!, element),
                  );
                  return bound;
                },
                apply: (value) => {
                  if (bound && ['TOP', 'CENTER', 'BOTTOM'].includes(value))
                    void submit({ verticalAlignment: value });
                },
              }
            : undefined,
          apply: (draft) => {
            void submit(draft);
          },
          dismiss: () => close(true),
          appearanceEnabled: options.appearanceAvailable?.() ?? false,
          appearance: options.onAppearance
            ? () => {
                if (disposed || pending || captured !== lease || !options.port.isCurrent(lease))
                  return;
                // Close this modal before the existing appearance tool recaptures its own owner.
                close(false);
                options.onAppearance?.();
              }
            : undefined,
        });
        opening = false;
      };
      // One modal owner capture, independent optional feature reads; no capability flag grants authority.
      const capabilities = lease.state.capabilities as any;
      if (propertiesSelection) {
        opening = true;
        const vertical =
          capabilities?.originalCellVerticalAlignmentAvailable === true
            ? options.port.captureVerticalAlignment(propertiesSelection).catch(() => undefined)
            : Promise.resolve(undefined);
        const insets = options.port.captureInsets(propertiesSelection).catch(() => undefined);
        const tableInsets = propertiesSelection.tableDefaultInsets
          ? options.port.captureTableDefaultInsets(propertiesSelection).catch(() => undefined)
          : Promise.resolve(undefined);
        const offered = propertiesSelection.captionSide;
        const verticalEditor =
          offered?.axis === 'vertical' ? options.captionSideEditors?.[offered.format] : undefined;
        const lateralEditor =
          offered?.axis === 'lateral' ? options.captionLateralEditors?.[offered.format] : undefined;
        const readCaption = async () => {
          if (!offered || !propertiesSelection.current()) return undefined;
          const { target } = offered;
          const token = propertiesSelection.state.token;
          const current = () => propertiesSelection.current();
          if (verticalEditor?.available()) {
            const lease = await verticalEditor.capture(target, token, current);
            return bindCaptionLease(verticalEditor, lease, verticalCaption);
          }
          if (lateralEditor?.available()) {
            const lease = await lateralEditor.capture(target, token, current);
            return bindCaptionLease(lateralEditor, lease, lateralCaption);
          }
          return undefined;
        };
        const caption = readCaption().catch(() => undefined);
        void Promise.all([vertical, insets, tableInsets, caption])
          .then(([v, i, t, c]) => mount(v?.state === 'available' ? v.capture : undefined, i, t, c))
          .catch(() => {
            if (!disposed && ticket === epoch) close(false);
          });
      } else if (capabilities?.originalCellVerticalAlignmentAvailable === true) {
        opening = true;
        void options.port.captureVerticalAlignment().then(
          (v) => mount(v.state === 'available' ? v.capture : undefined),
          () => mount(),
        );
      } else mount();
    },
    close: () => close(true),
    dispose() {
      if (disposed) return;
      disposed = true;
      try {
        unsubscribe();
      } finally {
        try {
          close(false);
        } finally {
          options.port.dispose();
        }
      }
    },
  };
}
export function createTableCellPropertiesTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  core: Partial<TableCellCore>;
  captionSideEditors?: Partial<Record<'hwp5' | 'hwpx', CaptionSideEditor>>;
  captionLateralEditors?: Partial<Record<'hwp5' | 'hwpx', CaptionLateralEditor>>;
  onStatus: (value: string) => void;
  onClose: () => void;
  onPresentationChange?: () => void;
  onAppearance?: () => void;
  appearanceAvailable?: () => boolean;
}) {
  return createTableCellPropertiesController({
    ...options,
    port: createTableCellPropertiesPort(options.editor, options.core),
  });
}
