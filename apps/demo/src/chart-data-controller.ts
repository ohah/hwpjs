import type {
  HwpxChartSeriesRenamePort,
  RenameCapture,
  RenameDiscovery,
  RenameDraft,
  RenameChoice,
} from './hwpx-chart-series-rename-port.ts';
import type { ChartSeriesPlotOffer, HwpxChartSeriesPlotDiscovery } from '@hwpjs/core';
import type { ChartCapture, ChartDataPort, ChartTarget } from './chart-data-port.ts';
import {
  chartCategoryChangeError,
  type ChartCategoryChange,
  type ChartCategoryObservation,
} from './chart-category-structure-view.ts';
import {
  hwpxChartCategoryChange,
  projectHwpxChartCategories,
  type HwpxChartCategoryUiCapture,
  type HwpxChartCategoryUiPort,
} from './hwpx-chart-category-ui-port.ts';

import type { ChartPointSeriesChoice, ChartPointSeriesView } from './chart-point-structure-view.ts';
import type { Hwp5ChartPointUiChange } from './hwp5-chart-point-ui-port.ts';
import type {
  HwpxChartPointUiCapture,
  HwpxChartPointUiChange,
  HwpxChartPointUiPort,
} from './hwpx-chart-point-ui-port.ts';

import type { RightAxisBoundsViewValue } from './chart-right-value-axis-bounds-view.ts';
import {
  checkedRightAxisBoundsDraft,
  invalidRightAxisBounds,
  projectRightAxisBounds,
  type HwpxChartRightAxisUiCapture,
  type HwpxChartRightAxisUiPort,
} from './hwpx-chart-right-axis-ui-port.ts';

import type {
  BarDirection,
  BarGrouping,
  LineAreaGrouping,
  ChartChoiceChange,
  ChartKindChange,
  ConvertibleKind,
  Convertible3DKind,
} from './chart-kind-change-view.ts';
import type {
  HwpxChartBarGroupingUiCapture,
  HwpxChartBarGroupingUiPort,
} from './hwpx-chart-bar-grouping-ui-port.ts';
import type {
  HwpxChartLineAreaGroupingUiCapture,
  HwpxChartLineAreaGroupingUiPort,
} from './hwpx-chart-line-area-grouping-ui-port.ts';
import type {
  HwpxChartBarDirectionUiCapture,
  HwpxChartBarDirectionUiPort,
} from './hwpx-chart-bar-direction-ui-port.ts';
import { oppositeChartKind } from './chart-kind-change-view.ts';
import type { HwpxChartKindUiPort } from './hwpx-chart-kind-ui-port.ts';

import {
  editableChartSeriesPlot,
  chartSeriesAddBudgetError,
  chartSeriesAddInputError,
  chartSeriesXyInputError,
  chartSeriesXyPointError,
  matchesChartSeriesCategories,
  matchesChartSeriesXy,
  type ChartSeriesCapture,
  type ChartSeriesEditDraft,
} from './chart-series-draft.ts';

/** Engine errors are names for developers. Only sentences reach the user. */
const readable = (error: unknown, fallback: string) => {
  const message = (error as Error)?.message ?? '';
  return /[가-힣]/.test(message) ? message : fallback;
};
export interface ChartSeriesPort {
  capture(chart: ChartCapture): Promise<ChartSeriesCapture | null>;
  current(capture: ChartSeriesCapture): boolean;
  discoverPlots?(chart: ChartCapture): Promise<HwpxChartSeriesPlotDiscovery | null>;
  discoveryCurrent?(discovery: HwpxChartSeriesPlotDiscovery): boolean;
  capturePlot?(
    discovery: HwpxChartSeriesPlotDiscovery,
    offer: ChartSeriesPlotOffer,
  ): Promise<ChartSeriesCapture>;
  apply(
    capture: ChartSeriesCapture,
    draft: ChartSeriesEditDraft,
  ): ReturnType<ChartDataPort['apply']>;
  release?(capture: ChartSeriesCapture): Promise<void>;
}

export interface ChartDataView {
  focus(): void;
  destroy(): void;
  setBusy(busy: boolean): void;
  setStatus(text: string): void;
  showCapture(capture: ChartCapture | null): void;
  invalidate(): void;
  showRenameChoices?(discovery: RenameDiscovery | null): void;
  showRenameCapture?(capture: RenameCapture | null): void;
  showBarGrouping?(grouping: BarGrouping | null, standardAvailable?: boolean): void;
  showLineAreaGrouping?(grouping: LineAreaGrouping | null): void;
  showBarDirection?(direction: BarDirection | null): void;
  showChartKind?(kind: ConvertibleKind | Convertible3DKind | null): void;
  showRightAxisBounds?(bounds: RightAxisBoundsViewValue | null): void;
  setPointAvailable?(available: boolean): void;
  showPointChoices?(choices: readonly ChartPointSeriesChoice[] | null): void;
  showPointCapture?(capture: ChartPointSeriesView | null, bubble?: boolean): void;
  setCategoryAvailable?(available: boolean): void;
  showCategoryCapture?(capture: ChartCategoryObservation | null): void;
  showPlotChoices?(discovery: HwpxChartSeriesPlotDiscovery | null): void;
  showSeriesDraft?(capture: ChartSeriesCapture | null, draft: ChartSeriesEditDraft | null): void;
}
export type ChartDataViewFactory = (
  targets: readonly ChartTarget[],
  callbacks: {
    onSelect(target: ChartTarget): void;
    onApply(
      values: readonly string[],
      rename?: RenameDraft,
      category?: ChartCategoryChange,
      point?: Hwp5ChartPointUiChange,
      bounds?: RightAxisBoundsViewValue,
      kind?: ChartKindChange,
      direction?: ChartChoiceChange<BarDirection>,
      grouping?: ChartChoiceChange<BarGrouping>,
      lineAreaGrouping?: ChartChoiceChange<LineAreaGrouping>,
    ): void;
    onCategoryOpen?(): void;
    onPointOpen?(): void;
    onPointSelect?(choice: ChartPointSeriesChoice | null): void;
    onRenameSelect?(discovery: RenameDiscovery, choice: RenameChoice | null): void;
    onDismiss(): void;
    onPlotSelect?(
      discovery: HwpxChartSeriesPlotDiscovery,
      offer: ChartSeriesPlotOffer | null,
    ): void;
    onSeriesDraft?(capture: ChartSeriesCapture, draft: ChartSeriesEditDraft | null): void;
    onComposition?(active: boolean): void;
  },
) => ChartDataView;

export function createChartDataController(options: {
  port: ChartDataPort;
  seriesPort?: ChartSeriesPort;
  categoryPort?: HwpxChartCategoryUiPort;
  pointPort?: HwpxChartPointUiPort;
  rightAxisPort?: HwpxChartRightAxisUiPort;
  kindPort?: HwpxChartKindUiPort;
  kind3DPort?: HwpxChartKindUiPort<Convertible3DKind>;
  directionPort?: HwpxChartBarDirectionUiPort;
  groupingPort?: HwpxChartBarGroupingUiPort;
  lineAreaGroupingPort?: HwpxChartLineAreaGroupingUiPort;
  renamePort?: HwpxChartSeriesRenamePort;
  createView: ChartDataViewFactory;
  onStatus(text: string): void;
  onClose(): void;
  onPresentationChange?(): void;
}) {
  let disposed = false,
    pending = false,
    epoch = 0;
  type State = ReturnType<ChartDataPort['getState']>;
  type Session = {
    view: ChartDataView;
    capture: ChartCapture | null;
    state: State;
    series: ChartSeriesCapture | null;
    category: HwpxChartCategoryUiCapture | null;
    point: HwpxChartPointUiCapture | null;
    rightAxis: HwpxChartRightAxisUiCapture | null;
    kind: KindOwner | null;
    direction: HwpxChartBarDirectionUiCapture | null;
    grouping: HwpxChartBarGroupingUiCapture | null;
    lineAreaGrouping: HwpxChartLineAreaGroupingUiCapture | null;
    draft: ChartSeriesEditDraft | null;
    discovery: HwpxChartSeriesPlotDiscovery | null;
    plot: ChartSeriesPlotOffer | null;
    plotTicket: number;
    renameTicket: number;
    renameDiscovery: RenameDiscovery | null;
    renameCapture: RenameCapture | null;
    composing: boolean;
  };
  let session: Session | undefined;
  type DocumentIdentity = Pick<State, 'editorId' | 'documentId' | 'generation'>;
  let uncertainSeriesDocument: DocumentIdentity | undefined;
  const sameDocument = (a: DocumentIdentity, b: DocumentIdentity) =>
    a.editorId === b.editorId && a.documentId === b.documentId && a.generation === b.generation;
  function rememberUncertainSeries({ editorId, documentId, generation }: DocumentIdentity) {
    uncertainSeriesDocument = { editorId, documentId, generation };
  }
  const seriesPort = options.seriesPort;
  let releasing = Promise.resolve();
  function releaseSeries(capture: ChartSeriesCapture | null | undefined) {
    const release = seriesPort?.release;
    if (capture && release)
      releasing = releasing.then(() => release.call(seriesPort, capture)).catch(() => {});
    return releasing;
  }
  function sameSeriesAddresses(before: ChartSeriesCapture, after: ChartSeriesCapture) {
    const a = editableChartSeriesPlot(before);
    const b = editableChartSeriesPlot(after);
    return (
      !!a &&
      !!b &&
      a.kind === b.kind &&
      a.canAdd === b.canAdd &&
      a.xy?.scatterStyle === b.xy?.scatterStyle &&
      a.xy?.minPoints === b.xy?.minPoints &&
      a.xy?.maxPoints === b.xy?.maxPoints &&
      a.categories.length === b.categories.length &&
      a.categories.every(
        ({ id, name }, i) => id === b.categories[i].id && name === b.categories[i].name,
      ) &&
      a.series.length === b.series.length &&
      a.series.every(
        ({ id, name, canRemove, pointCount }, i) =>
          id === b.series[i].id &&
          name === b.series[i].name &&
          canRemove === b.series[i].canRemove &&
          pointCount === b.series[i].pointCount,
      )
    );
  }
  const renamePort = options.renamePort;
  let renameWork = Promise.resolve();
  async function releaseRename(capture: RenameCapture) {
    try {
      await renamePort?.release?.(capture);
    } catch {
      // The dialog has already retired this capture.
    }
  }
  function clearRenameCapture(current: Session) {
    current.renameTicket++;
    const capture = current.renameCapture;
    current.renameCapture = null;
    if (capture) renameWork = renameWork.then(() => releaseRename(capture));
    current.view.showRenameCapture?.(null);
  }
  function clearRename(current: Session) {
    clearRenameCapture(current);
    current.renameDiscovery = null;
    current.view.showRenameChoices?.(null);
  }
  function discoverRename(current: Session, chart: ChartCapture) {
    if (!renamePort) return;
    const live = () =>
      !disposed && current === session && chart === current.capture && options.port.current(chart);
    renameWork = renameWork.then(async () => {
      try {
        if (!live()) return;
        const discovery = await renamePort.discover(chart);
        if (!discovery || !live() || !renamePort.discoveryCurrent(discovery)) return;
        current.renameDiscovery = discovery;
        current.view.showRenameChoices?.(discovery);
      } catch {
        // Unavailable name capture must leave the existing data controls usable.
      }
    });
  }
  function selectRename(current: Session, discovery: RenameDiscovery, choice: RenameChoice | null) {
    const chart = current.capture;
    if (
      !renamePort ||
      !chart ||
      disposed ||
      current !== session ||
      pending ||
      current.composing ||
      blocked() ||
      current.renameDiscovery !== discovery ||
      !options.port.current(chart) ||
      !renamePort.discoveryCurrent(discovery) ||
      (choice &&
        (!discovery.plots.includes(choice.plot) ||
          !choice.plot.series.includes(choice.series) ||
          !choice.series.canRename))
    )
      return;
    clearRenameCapture(current);
    if (!choice) return;
    const { plot, series } = choice;
    const ticket = current.renameTicket;
    const live = () =>
      !disposed &&
      current === session &&
      current.renameTicket === ticket &&
      !pending &&
      current.capture === chart &&
      current.renameDiscovery === discovery &&
      options.port.current(chart) &&
      renamePort.discoveryCurrent(discovery);
    renameWork = renameWork.then(async () => {
      try {
        if (!live()) return;
        const capture = await renamePort.capture(discovery, plot, series);
        if (!capture) return;
        if (!live() || capture.seriesRenameAvailable !== true || !renamePort.current(capture)) {
          await releaseRename(capture);
          return;
        }
        current.renameCapture = capture;
        current.view.showRenameCapture?.(capture);
      } catch {
        if (live()) current.view.setStatus('선택한 차트 계열의 이름을 변경할 수 없습니다.');
      }
    });
  }
  function clearSeries(current: Session) {
    current.plotTicket++;
    void releaseSeries(current.series);
    current.series = current.draft = current.discovery = current.plot = null;
    current.view.showPlotChoices?.(null);
    current.view.showSeriesDraft?.(null, null);
    resetPoints(current);
  }
  const categoryPort = options.categoryPort;
  let categoryWork = Promise.resolve();
  async function releaseCategory(capture: HwpxChartCategoryUiCapture) {
    try {
      await categoryPort?.release(capture);
    } catch {
      // The dialog has retired this owner.
    }
  }
  function clearCategory(current: Session) {
    const owner = current.category;
    current.category = null;
    if (owner) categoryWork = categoryWork.then(() => releaseCategory(owner));
    current.view.showCategoryCapture?.(null);
  }
  function openCategory(current: Session) {
    const chart = current.capture;
    if (
      disposed ||
      current !== session ||
      pending ||
      blocked() ||
      current.composing ||
      !categoryPort?.available() ||
      !chart ||
      !options.port.current(chart) ||
      current.category
    )
      return;
    pending = true;
    current.view.setBusy(true);
    changed();
    const live = () =>
      !disposed && current === session && current.capture === chart && options.port.current(chart);
    categoryWork = categoryWork.then(async () => {
      let captured = false;
      try {
        if (!live()) return;
        const owner = await categoryPort.capture(chart.target);
        if (
          !live() ||
          !categoryPort.current(owner) ||
          owner.schemaVersion !== 1 ||
          owner.target.section !== chart.target.section ||
          owner.target.wrapper !== chart.target.wrapper
        ) {
          await releaseCategory(owner);
          return;
        }
        current.category = owner;
        captured = true;
      } catch {
        if (live()) current.view.setStatus('이 차트의 범주를 추가하거나 삭제할 수 없습니다.');
      } finally {
        pending = false;
        if (!disposed && current === session) {
          current.view.setBusy(false);
          reconcile(current);
          if (captured && current.category)
            current.view.showCategoryCapture?.(projectHwpxChartCategories(current.category));
        }
        if (!disposed) changed();
      }
    });
  }
  const pointPort = options.pointPort;
  let pointWork = Promise.resolve();
  async function releasePoint(capture: HwpxChartPointUiCapture) {
    try {
      await pointPort?.release(capture);
    } catch {
      // The dialog no longer owns this capture.
    }
  }
  function clearPoint(current: Session) {
    const owner = current.point;
    current.point = null;
    if (owner) pointWork = pointWork.then(() => releasePoint(owner));
    current.view.showPointCapture?.(null);
  }
  function resetPoints(current: Session) {
    clearPoint(current);
    current.view.showPointChoices?.(null);
    current.view.setPointAvailable?.(false);
  }
  function liveXyPlot(current: Session) {
    const owner = current.series;
    const plot = editableChartSeriesPlot(owner);
    return owner && plot?.xy && seriesPort?.current(owner) ? plot : null;
  }
  function openPoints(current: Session) {
    const plot = liveXyPlot(current);
    if (
      !pointPort?.available() ||
      !plot?.xy ||
      pending ||
      blocked() ||
      current.composing ||
      !current.capture ||
      !options.port.current(current.capture)
    )
      return;
    current.view.showPointChoices?.(
      plot.series.map(({ id, name }) => ({ seriesNode: Number(id), name })),
    );
  }
  function selectPointSeries(current: Session, choice: ChartPointSeriesChoice | null) {
    const chart = current.capture;
    const series = current.series;
    const plot = liveXyPlot(current);
    if (
      !pointPort ||
      !chart ||
      !series ||
      !plot?.xy ||
      disposed ||
      current !== session ||
      pending ||
      current.composing ||
      blocked() ||
      !options.port.current(chart)
    )
      return;
    clearPoint(current);
    const idx = choice?.seriesNode;
    const offered = plot.series.find((row) => row.id === String(idx));
    if (idx === undefined || !Number.isSafeInteger(idx) || idx < 0 || !offered) return;
    const live = () =>
      !disposed &&
      session === current &&
      current.capture === chart &&
      current.series === series &&
      options.port.current(chart) &&
      seriesPort?.current(series);
    pending = true;
    current.view.setBusy(true);
    changed();
    pointWork = pointWork.then(async () => {
      try {
        if (!live() || !pointPort.available()) return;
        const owner = await pointPort.capture({ ...chart.target, seriesIdx: idx });
        if (
          !live() ||
          !pointPort.current(owner) ||
          owner.schemaVersion !== 1 ||
          owner.target.section !== chart.target.section ||
          owner.target.wrapper !== chart.target.wrapper ||
          owner.target.seriesIdx !== idx ||
          owner.series.idx !== idx ||
          owner.series.name !== offered.name ||
          owner.points.length !== offered.pointCount ||
          owner.plotKind !== plot.kind ||
          owner.scatterStyle !== plot.xy?.scatterStyle
        ) {
          await releasePoint(owner);
          return;
        }
        current.point = owner;
        current.view.showPointCapture?.(
          {
            seriesNode: idx,
            name: owner.series.name,
            points: owner.points,
            canAdd: owner.canAdd,
            canRemove: owner.canRemove,
          },
          owner.plotKind === 'bubbleChart',
        );
      } catch {
        if (live()) current.view.setStatus('선택한 계열의 점을 변경할 수 없습니다.');
      } finally {
        pending = false;
        if (!disposed && current === session) {
          current.view.setBusy(false);
          reconcile(current);
        }
        if (!disposed) changed();
      }
    });
  }
  const rightAxisPort = options.rightAxisPort;
  let rightAxisWork = Promise.resolve();
  async function releaseRightAxis(owner: HwpxChartRightAxisUiCapture) {
    try {
      await rightAxisPort?.release(owner);
    } catch {
      // The view has already retired the capture.
    }
  }
  function clearRightAxis(current: Session) {
    const owner = current.rightAxis;
    current.rightAxis = null;
    if (owner) rightAxisWork = rightAxisWork.then(() => releaseRightAxis(owner));
    current.view.showRightAxisBounds?.(null);
  }
  async function captureRightAxis(current: Session, chart: ChartCapture) {
    if (!rightAxisPort) return;
    const live = () =>
      !disposed && session === current && current.capture === chart && options.port.current(chart);
    await rightAxisWork;
    if (!live() || !rightAxisPort.available()) return;
    let owner: HwpxChartRightAxisUiCapture;
    try {
      owner = await rightAxisPort.capture(chart.target);
    } catch {
      // Readable charts can lack an editable explicit right axis.
      return;
    }
    if (
      !live() ||
      !rightAxisPort.current(owner) ||
      owner.schemaVersion !== 1 ||
      owner.target.section !== chart.target.section ||
      owner.target.wrapper !== chart.target.wrapper
    ) {
      await releaseRightAxis(owner);
      return;
    }
    current.rightAxis = owner;
    current.view.showRightAxisBounds?.(projectRightAxisBounds(owner));
  }
  const { kindPort, kind3DPort } = options;
  type KindOwner = {
    kind: ConvertibleKind | Convertible3DKind;
    current(): boolean;
    convert(): ReturnType<HwpxChartKindUiPort['apply']>;
    release(): void | Promise<unknown>;
  };
  let kindWork = Promise.resolve();
  async function releaseKind(owner: KindOwner) {
    try {
      await owner.release();
    } catch {
      // The dialog has already cleared this owner.
    }
  }
  function clearKind(current: Session) {
    const owner = current.kind;
    current.kind = null;
    if (owner) kindWork = kindWork.then(() => releaseKind(owner));
    current.view.showChartKind?.(null);
  }
  async function captureKind(current: Session, chart: ChartCapture) {
    const live = () =>
      !disposed && session === current && current.capture === chart && options.port.current(chart);
    await kindWork;
    async function captureWith<Kind extends ConvertibleKind | Convertible3DKind>(
      port: HwpxChartKindUiPort<Kind> | undefined,
      choices: Readonly<Record<Kind, Kind>>,
    ): Promise<KindOwner | null> {
      if (!live() || !port?.available()) return null;
      let capture;
      try {
        capture = await port.capture(chart.target);
      } catch {
        // Readable charts can lack a supported conversion.
        return null;
      }
      const expected = capture.kind;
      const owner: KindOwner = {
        kind: expected,
        current: () => port.current(capture),
        convert: () => port.apply(capture, { expected, value: choices[expected] }),
        release: () => port.release(capture),
      };
      if (
        !live() ||
        !owner.current() ||
        !Object.hasOwn(choices, expected) ||
        capture.schemaVersion !== 1 ||
        capture.target.section !== chart.target.section ||
        capture.target.wrapper !== chart.target.wrapper
      ) {
        await releaseKind(owner);
        return null;
      }
      return owner;
    }
    const owner =
      (await captureWith(kindPort, {
        lineChart: oppositeChartKind.lineChart,
        areaChart: oppositeChartKind.areaChart,
      })) ??
      (await captureWith(kind3DPort, {
        line3DChart: oppositeChartKind.line3DChart,
        area3DChart: oppositeChartKind.area3DChart,
      }));
    if (!owner) return;
    if (!live() || !owner.current()) {
      await releaseKind(owner);
      return;
    }
    current.kind = owner;
    current.view.showChartKind?.(owner.kind);
  }
  const directionPort = options.directionPort;
  let directionWork = Promise.resolve();
  async function releaseDirection(owner: HwpxChartBarDirectionUiCapture) {
    try {
      await directionPort?.release(owner);
    } catch {
      // The dialog has already cleared this owner.
    }
  }
  function clearDirection(current: Session) {
    const owner = current.direction;
    current.direction = null;
    if (owner) directionWork = directionWork.then(() => releaseDirection(owner));
    current.view.showBarDirection?.(null);
  }
  async function captureDirection(current: Session, chart: ChartCapture) {
    if (!directionPort) return;
    const live = () =>
      !disposed && session === current && current.capture === chart && options.port.current(chart);
    await directionWork;
    if (!live() || !directionPort.available()) return;
    let owner: HwpxChartBarDirectionUiCapture;
    try {
      owner = await directionPort.capture(chart.target);
    } catch {
      // Readable charts can lack a supported bar direction.
      return;
    }
    if (
      !live() ||
      !directionPort.current(owner) ||
      (owner.schemaVersion !== 1 && owner.schemaVersion !== 2) ||
      owner.target.section !== chart.target.section ||
      owner.target.wrapper !== chart.target.wrapper
    ) {
      await releaseDirection(owner);
      return;
    }
    current.direction = owner;
    current.view.showBarDirection?.(owner.direction);
  }
  const groupingPort = options.groupingPort;
  let groupingWork = Promise.resolve();
  async function releaseGrouping(owner: HwpxChartBarGroupingUiCapture) {
    try {
      await groupingPort?.release(owner);
    } catch {
      // The dialog has already cleared this owner.
    }
  }
  function clearGrouping(current: Session) {
    const owner = current.grouping;
    current.grouping = null;
    if (owner) groupingWork = groupingWork.then(() => releaseGrouping(owner));
    current.view.showBarGrouping?.(null);
  }
  async function captureGrouping(current: Session, chart: ChartCapture) {
    if (!groupingPort) return;
    const live = () =>
      !disposed && session === current && current.capture === chart && options.port.current(chart);
    await groupingWork;
    if (!live() || !groupingPort.available()) return;
    let owner: HwpxChartBarGroupingUiCapture;
    try {
      owner = await groupingPort.capture(chart.target);
    } catch {
      // Readable charts can lack a supported bar grouping.
      return;
    }
    if (
      !live() ||
      !groupingPort.current(owner) ||
      (owner.schemaVersion !== 1 && owner.schemaVersion !== 2) ||
      owner.target.section !== chart.target.section ||
      owner.target.wrapper !== chart.target.wrapper
    ) {
      await releaseGrouping(owner);
      return;
    }
    current.grouping = owner;
    current.view.showBarGrouping?.(owner.grouping, owner.schemaVersion === 2);
  }
  const lineAreaGroupingPort = options.lineAreaGroupingPort;
  let lineAreaGroupingWork = Promise.resolve();
  async function releaseLineAreaGrouping(owner: HwpxChartLineAreaGroupingUiCapture) {
    try {
      await lineAreaGroupingPort?.release(owner);
    } catch {
      // The dialog has already cleared this owner.
    }
  }
  function clearLineAreaGrouping(current: Session) {
    const owner = current.lineAreaGrouping;
    current.lineAreaGrouping = null;
    if (owner)
      lineAreaGroupingWork = lineAreaGroupingWork.then(() => releaseLineAreaGrouping(owner));
    current.view.showLineAreaGrouping?.(null);
  }
  async function captureLineAreaGrouping(current: Session, chart: ChartCapture) {
    if (!lineAreaGroupingPort) return;
    const live = () =>
      !disposed && session === current && current.capture === chart && options.port.current(chart);
    await lineAreaGroupingWork;
    if (!live() || !lineAreaGroupingPort.available()) return;
    let owner: HwpxChartLineAreaGroupingUiCapture;
    try {
      owner = await lineAreaGroupingPort.capture(chart.target);
    } catch {
      // Readable charts can lack a supported line or area grouping.
      return;
    }
    if (
      !live() ||
      !lineAreaGroupingPort.current(owner) ||
      owner.schemaVersion !== 1 ||
      owner.target.section !== chart.target.section ||
      owner.target.wrapper !== chart.target.wrapper
    ) {
      await releaseLineAreaGrouping(owner);
      return;
    }
    current.lineAreaGrouping = owner;
    current.view.showLineAreaGrouping?.(owner.grouping);
  }
  function invalidate(current: Session) {
    clearRename(current);
    clearSeries(current);
    clearCategory(current);
    clearRightAxis(current);
    clearKind(current);
    clearDirection(current);
    clearGrouping(current);
    clearLineAreaGrouping(current);
    current.capture = null;
    current.view.setCategoryAvailable?.(false);
    current.view.invalidate();
  }
  function blocked() {
    return (
      uncertainSeriesDocument !== undefined &&
      sameDocument(uncertainSeriesDocument, options.port.getState())
    );
  }
  const uncertainMessage =
    '차트 계열 편집 결과를 확인할 수 없습니다. 문서를 다시 열기 전에는 다시 적용하지 마세요.';
  const notify = (callback: () => void) => {
    try {
      callback();
    } catch {
      /* UI failure cannot undo a commit. */
    }
  };
  const changed = () => notify(() => options.onPresentationChange?.());
  function close(restore = false) {
    epoch++;
    const old = session;
    session = undefined;
    void releaseSeries(old?.series);
    if (old) {
      clearRename(old);
      clearCategory(old);
      resetPoints(old);
      clearRightAxis(old);
      clearKind(old);
      clearDirection(old);
      clearGrouping(old);
      clearLineAreaGrouping(old);
    }
    old?.view.destroy();
    const latest = options.port.getState();
    if (
      restore &&
      old &&
      !disposed &&
      !pending &&
      latest.status === 'ready' &&
      sameDocument(old.state, latest)
    )
      notify(options.onClose);
  }
  async function select(target: ChartTarget) {
    const current = session;
    if (!current || disposed || pending || current.composing || blocked()) return;
    const ticket = ++epoch;
    pending = true;
    clearRename(current);
    clearSeries(current);
    clearCategory(current);
    clearRightAxis(current);
    clearKind(current);
    clearDirection(current);
    clearGrouping(current);
    clearLineAreaGrouping(current);
    current.capture = null;
    current.view.showCapture(null);
    current.view.setCategoryAvailable?.(false);
    current.view.setBusy(true);
    changed();
    try {
      if (disposed || current !== session || ticket !== epoch) return;
      const capture = await options.port.capture(target);
      if (disposed || current !== session || ticket !== epoch) return;
      if (!options.port.current(capture)) throw Error('문서가 바뀌었습니다. 창을 다시 열어주세요.');
      current.capture = capture;
      current.view.showCapture(capture);
      current.view.setStatus('수정한 값을 한 번에 적용합니다.');
      if (rightAxisPort) {
        await captureRightAxis(current, capture);
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
      }
      if (kindPort || kind3DPort) {
        await captureKind(current, capture);
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
      }
      if (directionPort) {
        await captureDirection(current, capture);
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
      }
      if (groupingPort) {
        await captureGrouping(current, capture);
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
      }
      if (lineAreaGroupingPort) {
        await captureLineAreaGrouping(current, capture);
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
      }
      if (categoryPort) {
        await categoryWork;
        if (disposed || current !== session || ticket !== epoch) return;
        current.view.setCategoryAvailable?.(
          options.port.current(capture) && categoryPort.available(),
        );
      }
      if (seriesPort) {
        await releasing;
        if (disposed || current !== session || ticket !== epoch) return;
        if (!options.port.current(capture)) {
          invalidate(current);
          return;
        }
        const series = await seriesPort.capture(capture);
        if (disposed || current !== session || ticket !== epoch) {
          await releaseSeries(series);
          return;
        }
        if (!options.port.current(capture)) {
          invalidate(current);
          await releaseSeries(series);
          return;
        }
        if (series && editableChartSeriesPlot(series) && seriesPort.current(series)) {
          current.series = series;
          current.view.showSeriesDraft?.(series, null);
          if (pointPort && liveXyPlot(current)) {
            await pointWork;
            if (disposed || current !== session || ticket !== epoch) return;
            current.view.setPointAvailable?.(
              !!liveXyPlot(current) && options.port.current(capture) && pointPort.available(),
            );
          }
        } else {
          await releaseSeries(series);
          if (!series && seriesPort.discoverPlots && current === session && ticket === epoch) {
            const discovery = await seriesPort.discoverPlots(capture);
            if (
              discovery &&
              !disposed &&
              current === session &&
              ticket === epoch &&
              options.port.current(capture) &&
              seriesPort.discoveryCurrent?.(discovery) &&
              discovery.plots.some(({ canAdd, canRemove }) => canAdd || canRemove)
            ) {
              current.discovery = discovery;
              current.view.showPlotChoices?.(discovery);
            }
          }
        }
      }
    } catch (error) {
      if (!disposed && current === session && ticket === epoch)
        current.view.setStatus(
          readable(
            error,
            current.capture
              ? '이 차트에는 계열을 추가하거나 지울 수 없습니다. 값과 이름은 고칠 수 있습니다.'
              : '차트의 값을 읽지 못했습니다.',
          ),
        );
    } finally {
      pending = false;
      if (!disposed && current === session) {
        current.view.setBusy(false);
        if (current.capture) discoverRename(current, current.capture);
      }
      if (!disposed) changed();
    }
  }
  let choosingPlot = Promise.resolve();
  function selectPlot(
    current: Session,
    discovery: HwpxChartSeriesPlotDiscovery,
    offer: ChartSeriesPlotOffer | null,
  ) {
    const capture = current.capture;
    if (
      !capture ||
      !seriesPort?.capturePlot ||
      current !== session ||
      disposed ||
      pending ||
      current.composing ||
      blocked() ||
      current.discovery !== discovery ||
      !options.port.current(capture) ||
      !seriesPort.discoveryCurrent?.(discovery) ||
      (offer && (!discovery.plots.includes(offer) || (!offer.canAdd && !offer.canRemove)))
    )
      return;
    const ticket = ++current.plotTicket;
    void releaseSeries(current.series);
    current.series = current.draft = null;
    current.plot = offer;
    current.view.showSeriesDraft?.(null, null);
    if (!offer) return;
    const live = () =>
      !disposed &&
      current === session &&
      !pending &&
      ticket === current.plotTicket &&
      current.discovery === discovery &&
      current.capture === capture &&
      options.port.current(capture) &&
      seriesPort.discoveryCurrent?.(discovery) === true;
    choosingPlot = choosingPlot
      .then(async () => {
        await releasing;
        if (!live()) return;
        try {
          const series = await seriesPort.capturePlot!(discovery, offer);
          if (!live() || !editableChartSeriesPlot(series) || !seriesPort.current(series)) {
            await releaseSeries(series);
            return;
          }
          current.series = series;
          current.view.showSeriesDraft?.(series, null);
          current.view.setStatus('수정한 값을 한 번에 적용합니다.');
        } catch (error) {
          if (live()) current.view.setStatus(readable(error, '선택한 계열을 바꿀 수 없습니다.'));
        }
      })
      .catch(() => {});
  }
  function stageSeries(
    current: Session,
    capture: ChartSeriesCapture,
    draft: ChartSeriesEditDraft | null,
  ) {
    if (
      !seriesPort ||
      disposed ||
      pending ||
      blocked() ||
      current !== session ||
      !current.capture ||
      current.series !== capture ||
      !options.port.current(current.capture) ||
      !seriesPort.current(capture)
    )
      return;
    const plot = editableChartSeriesPlot(capture);
    if (!plot) return;
    // IME updates may update a staged field, but cannot start or replace a draft.
    if (
      current.composing &&
      !(draft && draft.kind !== 'remove' && current.draft?.kind === draft.kind)
    )
      return;
    if (draft?.kind === 'add') {
      if (!plot.canAdd || !matchesChartSeriesCategories(plot, draft.values)) {
        current.view.setStatus('새 계열의 값은 현재 범주 순서와 일치해야 합니다.');
        return;
      }
      const budgetError = chartSeriesAddBudgetError(plot);
      if (budgetError) {
        current.view.setStatus(budgetError);
        return;
      }
      current.draft = Object.freeze({
        kind: 'add',
        name: draft.name,
        values: Object.freeze(
          draft.values.map(({ categoryId, value }) => Object.freeze({ categoryId, value })),
        ),
      });
    } else if (draft?.kind === 'add-xy') {
      if (!plot.canAdd || !matchesChartSeriesXy(plot, draft)) return;
      current.draft = Object.freeze({
        kind: 'add-xy',
        name: draft.name,
        points: Object.freeze(draft.points.map((point) => Object.freeze({ ...point }))),
      });
    } else if (draft?.kind === 'remove') {
      if (!plot.series.some(({ id, canRemove }) => id === draft.seriesId && canRemove)) return;
      current.draft = Object.freeze({ kind: 'remove', seriesId: draft.seriesId });
    } else current.draft = null;
    current.view.showSeriesDraft?.(capture, current.draft);
  }
  async function recaptureRejectedSeries(
    current: Session,
    capture: ChartCapture,
    series: ChartSeriesCapture,
    draft: ChartSeriesEditDraft,
  ) {
    if (!seriesPort) return;
    let freshSeries: ChartSeriesCapture | null = null;
    try {
      const fresh = await options.port.capture(capture.target);
      if (disposed || current !== session) return;
      if (!options.port.sameSource(capture, fresh) || !options.port.current(fresh))
        throw Error('StaleChartValueCapture');
      freshSeries =
        current.plot && current.discovery
          ? ((await seriesPort.capturePlot?.(current.discovery, current.plot)) ?? null)
          : await seriesPort.capture(fresh);
      if (disposed || current !== session) return;
      if (
        !freshSeries ||
        !options.port.current(fresh) ||
        !seriesPort.current(freshSeries) ||
        !sameSeriesAddresses(series, freshSeries)
      )
        throw Error('StaleChartSeriesCapture');
      clearRename(current);
      current.capture = fresh;
      discoverRename(current, fresh);
      current.series = freshSeries;
      freshSeries = null; // Dialog now owns this lease.
      current.view.showSeriesDraft?.(current.series, draft);
    } catch {
      if (!disposed && current === session) {
        if (current.plot && options.port.current(capture)) clearSeries(current);
        else invalidate(current);
      }
    } finally {
      await releaseSeries(freshSeries);
    }
  }
  async function apply(
    values: readonly string[],
    rename?: RenameDraft,
    category?: ChartCategoryChange,
    point?: Hwp5ChartPointUiChange,
    bounds?: RightAxisBoundsViewValue,
    kind?: ChartKindChange,
    direction?: ChartChoiceChange<BarDirection>,
    grouping?: ChartChoiceChange<BarGrouping>,
    lineAreaGrouping?: ChartChoiceChange<LineAreaGrouping>,
  ) {
    const current = session;
    if (!current?.capture || disposed || pending || current.composing || blocked()) return;
    const {
      capture,
      draft,
      series,
      category: categoryOwner,
      point: pointOwner,
      rightAxis,
      kind: kindOwner,
      direction: directionOwner,
      grouping: groupingOwner,
      lineAreaGrouping: lineAreaGroupingOwner,
    } = current;
    const changedPoints = () =>
      values.length !== capture.points.length ||
      values.some((value, i) => value !== capture.points[i].value);
    if (lineAreaGrouping) {
      if (
        draft ||
        category ||
        point ||
        rename ||
        bounds ||
        kind ||
        direction ||
        grouping ||
        changedPoints()
      ) {
        current.view.setStatus('선·영역 그룹 방식은 다른 차트 변경과 따로 적용하세요.');
        return;
      }
      if (
        !lineAreaGroupingOwner ||
        !lineAreaGroupingPort?.current(lineAreaGroupingOwner) ||
        !options.port.current(capture)
      ) {
        clearLineAreaGrouping(current);
        return;
      }
      if (
        lineAreaGrouping.expected !== lineAreaGroupingOwner.grouping ||
        lineAreaGrouping.value === lineAreaGrouping.expected ||
        !['standard', 'stacked', 'percentStacked'].includes(lineAreaGrouping.value)
      )
        return;
    }
    if (grouping) {
      if (draft || category || point || rename || bounds || kind || direction || changedPoints()) {
        current.view.setStatus('막대 그룹 방식은 다른 차트 변경과 따로 적용하세요.');
        return;
      }
      if (
        !groupingOwner ||
        !groupingPort?.current(groupingOwner) ||
        !options.port.current(capture)
      ) {
        clearGrouping(current);
        return;
      }
      if (
        grouping.expected !== groupingOwner.grouping ||
        grouping.value === grouping.expected ||
        (!(groupingOwner.schemaVersion === 2 && grouping.value === 'standard') &&
          !['clustered', 'stacked', 'percentStacked'].includes(grouping.value))
      )
        return;
    }
    if (direction) {
      if (draft || category || point || rename || bounds || kind || changedPoints()) {
        current.view.setStatus('막대 방향은 다른 차트 변경과 따로 적용하세요.');
        return;
      }
      if (
        !directionOwner ||
        !directionPort?.current(directionOwner) ||
        !options.port.current(capture)
      ) {
        clearDirection(current);
        return;
      }
      if (
        direction.expected !== directionOwner.direction ||
        direction.value !== (directionOwner.direction === 'col' ? 'bar' : 'col')
      )
        return;
    }
    if (kind) {
      if (draft || category || point || rename || bounds || changedPoints()) {
        current.view.setStatus('차트 종류는 다른 차트 변경과 따로 적용하세요.');
        return;
      }
      if (!kindOwner || !kindOwner.current() || !options.port.current(capture)) {
        clearKind(current);
        return;
      }
      if (kind.expected !== kindOwner.kind || kind.value !== oppositeChartKind[kindOwner.kind])
        return;
    }
    let boundsValue: ReturnType<typeof checkedRightAxisBoundsDraft> | undefined;
    if (bounds) {
      if (draft || category || point || rename || changedPoints()) {
        current.view.setStatus('오른쪽 값 축 범위는 다른 차트 변경과 따로 적용하세요.');
        return;
      }
      if (!rightAxis || !rightAxisPort?.current(rightAxis) || !options.port.current(capture)) {
        clearRightAxis(current);
        return;
      }
      try {
        boundsValue = checkedRightAxisBoundsDraft(bounds);
      } catch {
        current.view.setStatus(invalidRightAxisBounds);
        return;
      }
    }
    const categoryChange =
      category && categoryOwner ? hwpxChartCategoryChange(categoryOwner, category) : null;
    let pointChange: HwpxChartPointUiChange | undefined;
    if (point) {
      if (category || draft || rename || changedPoints()) {
        current.view.setStatus('차트 점 구조 변경은 값·이름 또는 계열 변경과 따로 적용하세요.');
        return;
      }
      if (
        !pointOwner ||
        !pointPort?.current(pointOwner) ||
        !liveXyPlot(current) ||
        !options.port.current(capture) ||
        point.seriesNode !== pointOwner.series.idx
      ) {
        clearPoint(current);
        return;
      }
      if (point.kind === 'append_point') {
        const error = chartSeriesXyPointError(point.point, '새 점');
        if (
          error ||
          !pointOwner.canAdd ||
          (point.point.size !== undefined) !== (pointOwner.plotKind === 'bubbleChart')
        ) {
          current.view.setStatus(error ?? '현재 계열에 점을 추가할 수 없습니다.');
          return;
        }
        pointChange = { add: point.point };
      } else {
        const expected = pointOwner.points[point.pointIndex];
        if (
          !pointOwner.canRemove ||
          !expected ||
          expected.x !== point.expected.x ||
          expected.y !== point.expected.y ||
          expected.size !== point.expected.size
        )
          return;
        pointChange = { remove: { ordinal: point.pointIndex, expected } };
      }
    }
    if (category) {
      if (draft || rename || changedPoints()) {
        current.view.setStatus('차트 범주 구조 변경은 값·이름 또는 계열 변경과 따로 적용하세요.');
        return;
      }
      if (
        !options.port.current(capture) ||
        !categoryOwner ||
        !categoryPort?.current(categoryOwner)
      ) {
        clearCategory(current);
        return;
      }
      const error = chartCategoryChangeError(category);
      if (!categoryChange || error) {
        current.view.setStatus(error ?? '현재 범주와 계열 순서를 다시 확인하세요.');
        return;
      }
    }
    if (rename) {
      if (
        !renamePort ||
        current.renameCapture !== rename.capture ||
        !current.renameDiscovery ||
        !options.port.current(capture) ||
        !renamePort.discoveryCurrent(current.renameDiscovery) ||
        !renamePort.current(rename.capture) ||
        rename.value === rename.capture.name
      )
        return;
      if (draft || changedPoints()) {
        current.view.setStatus('계열 이름 변경은 값·범주 또는 계열 구조 변경과 따로 적용하세요.');
        return;
      }
    }
    if (draft) {
      if (!options.port.current(capture)) {
        invalidate(current);
        return;
      }
      if (!seriesPort || !series || !seriesPort.current(series)) {
        clearSeries(current);
        current.view.setStatus('차트의 계열이 바뀌어 적용하지 않았습니다. 창을 다시 열어주세요.');
        return;
      }
      if (changedPoints()) {
        current.view.setStatus('차트 값 변경과 계열 변경은 따로 적용하세요.');
        return;
      }
      const plot = editableChartSeriesPlot(series);
      if (draft.kind === 'add') {
        if (!plot?.canAdd || !matchesChartSeriesCategories(plot, draft.values)) {
          current.view.setStatus('새 계열의 값은 현재 범주 순서와 일치해야 합니다.');
          return;
        }
        const error = chartSeriesAddBudgetError(plot) ?? chartSeriesAddInputError(draft);
        if (error) {
          current.view.setStatus(error);
          return;
        }
      } else if (draft.kind === 'add-xy') {
        if (!plot?.canAdd || !matchesChartSeriesXy(plot, draft)) {
          current.view.setStatus('새 계열의 점 개수와 좌표 형식을 확인하세요.');
          return;
        }
        const error = chartSeriesXyInputError(draft);
        if (error) {
          current.view.setStatus(error);
          return;
        }
      } else if (!plot?.series.some(({ id, canRemove }) => id === draft.seriesId && canRemove)) {
        current.view.setStatus('현재 계열을 삭제할 수 없습니다.');
        return;
      }
    }
    pending = true;
    current.view.setBusy(true);
    changed();
    try {
      if (disposed || current !== session) return;
      let result;
      if (lineAreaGrouping && lineAreaGroupingOwner && lineAreaGroupingPort) {
        if (!options.port.current(capture) || !lineAreaGroupingPort.current(lineAreaGroupingOwner))
          return;
        result = await lineAreaGroupingPort.apply(lineAreaGroupingOwner, lineAreaGrouping);
      } else if (grouping && groupingOwner && groupingPort) {
        if (!options.port.current(capture) || !groupingPort.current(groupingOwner)) return;
        result = await groupingPort.apply(groupingOwner, grouping);
      } else if (direction && directionOwner && directionPort) {
        if (!options.port.current(capture) || !directionPort.current(directionOwner)) return;
        result = await directionPort.apply(directionOwner, direction);
      } else if (kind && kindOwner) {
        if (!options.port.current(capture) || !kindOwner.current()) return;
        result = await kindOwner.convert();
      } else if (boundsValue && rightAxis && rightAxisPort) {
        if (!options.port.current(capture) || !rightAxisPort.current(rightAxis)) return;
        result = await rightAxisPort.apply(rightAxis, {
          expected: { minimum: rightAxis.minimum, maximum: rightAxis.maximum },
          value: boundsValue,
        });
      } else if (pointChange && pointOwner && pointPort) {
        if (!options.port.current(capture) || !pointPort.current(pointOwner)) return;
        result = await pointPort.apply(pointOwner, pointChange);
      } else if (categoryChange && categoryOwner && categoryPort) {
        if (!options.port.current(capture) || !categoryPort.current(categoryOwner)) return;
        result = await categoryPort.apply(categoryOwner, categoryChange);
      } else if (rename && renamePort) {
        if (
          current.renameCapture !== rename.capture ||
          !current.renameDiscovery ||
          !options.port.current(capture) ||
          !renamePort.discoveryCurrent(current.renameDiscovery) ||
          !renamePort.current(rename.capture)
        )
          return;
        result = await renamePort.apply(rename.capture, {
          expected: rename.capture.name,
          value: rename.value,
        });
      } else if (draft && series && seriesPort) {
        if (!options.port.current(capture) || !seriesPort.current(series)) return;
        result = await seriesPort.apply(series, draft);
      } else {
        result = await options.port.apply(capture, values);
      }
      if (
        (draft ||
          rename ||
          categoryChange ||
          pointChange ||
          boundsValue ||
          kind ||
          direction ||
          grouping ||
          lineAreaGrouping) &&
        !['rejected-unapplied', 'known-no-op', 'committed-with-snapshot'].includes(result.status)
      )
        rememberUncertainSeries(capture.state);
      if (disposed || current !== session) return;
      const latest = options.port.getState();
      if (
        latest.editorId !== capture.state.editorId ||
        latest.documentId !== capture.state.documentId ||
        latest.generation !== capture.state.generation
      ) {
        close();
        return;
      }
      if (
        result.status === 'rejected-unapplied' ||
        (result.status === 'known-no-op' && result.error)
      ) {
        if (
          draft &&
          series &&
          seriesPort &&
          (!seriesPort.current(series) || !options.port.current(capture))
        )
          await recaptureRejectedSeries(current, capture, series, draft);
        if (boundsValue && !disposed && session === current && options.port.current(capture)) {
          clearRightAxis(current);
          await captureRightAxis(current, capture);
        }
        if (kind && !disposed && session === current && options.port.current(capture)) {
          clearKind(current);
          await captureKind(current, capture);
        }
        if (direction && !disposed && session === current && options.port.current(capture)) {
          clearDirection(current);
          await captureDirection(current, capture);
        }
        if (grouping && !disposed && session === current && options.port.current(capture)) {
          clearGrouping(current);
          await captureGrouping(current, capture);
        }
        if (lineAreaGrouping && !disposed && session === current && options.port.current(capture)) {
          clearLineAreaGrouping(current);
          await captureLineAreaGrouping(current, capture);
        }
        if (!disposed && current === session && current.capture)
          current.view.setStatus(
            result.error === 'ProtectedChartContentOwner'
              ? '이 데이터를 사용하는 차트나 차트가 있는 영역이 보호되어 변경할 수 없습니다.'
              : (result.error ?? '변경을 적용하지 못했습니다.'),
          );
      } else {
        close();
        notify(() =>
          options.onStatus(
            result.status === 'known-no-op'
              ? '차트 값이 같습니다. 변경하지 않았습니다.'
              : result.status === 'committed-with-snapshot'
                ? lineAreaGrouping
                  ? '선·영역 그룹 방식을 변경했습니다.'
                  : grouping
                    ? '막대 그룹 방식을 변경했습니다.'
                    : direction
                      ? '막대 방향을 변경했습니다.'
                      : kind
                        ? '차트 종류를 변경했습니다.'
                        : boundsValue
                          ? '오른쪽 값 축 범위를 변경했습니다.'
                          : pointChange
                            ? '차트 점을 변경했습니다.'
                            : categoryChange
                              ? '차트 범주를 변경했습니다.'
                              : draft
                                ? '차트 계열을 변경했습니다.'
                                : rename
                                  ? '차트 계열 이름을 변경했습니다.'
                                  : '기존 차트 데이터를 수정했습니다.'
                : '차트 편집이 반영됐을 수 있습니다. 문서와 표시를 확인하세요. 다시 적용하지 마세요.',
          ),
        );
      }
    } catch (error) {
      if (
        draft ||
        rename ||
        categoryChange ||
        pointChange ||
        boundsValue ||
        kind ||
        direction ||
        grouping ||
        lineAreaGrouping
      )
        rememberUncertainSeries(capture.state);
      if (!disposed && current === session) {
        close();
        notify(() =>
          options.onStatus(
            '차트 처리 결과를 확인할 수 없습니다. 다시 적용하지 말고 문서를 확인하세요. ' +
              String(error),
          ),
        );
      }
    } finally {
      pending = false;
      if (!disposed && current === session) {
        current.view.setBusy(false);
        reconcile(current);
      }
      if (!disposed) changed();
    }
  }
  async function rebindPoints(current: Session, capture: ChartCapture) {
    pending = true;
    current.view.setBusy(true);
    changed();
    try {
      const fresh = await options.port.capture(capture.target);
      if (disposed || current !== session) return;
      if (!options.port.current(fresh) || !options.port.sameSource(capture, fresh))
        throw Error('StaleChartValueCapture');
      // The visible point fields still belong to exactly the same source.
      clearRename(current);
      current.capture = fresh;
      discoverRename(current, fresh);
    } catch {
      if (!disposed && current === session) invalidate(current);
    } finally {
      pending = false;
      if (!disposed && current === session) {
        if (current.capture && !options.port.current(current.capture)) invalidate(current);
        current.view.setBusy(false);
      }
      if (!disposed) changed();
    }
  }
  function reconcile(current: Session) {
    const capture = current.capture;
    const revoked =
      (current.discovery && !seriesPort?.discoveryCurrent?.(current.discovery)) ||
      (current.series && !seriesPort?.current(current.series));
    if (capture && !options.port.current(capture)) {
      const latest = options.port.getState();
      if (
        current.discovery &&
        revoked &&
        sameDocument(capture.state, latest) &&
        capture.state.operationRevision === latest.operationRevision &&
        capture.state.viewRevision === latest.viewRevision &&
        capture.state.nativeHistoryRevision === latest.nativeHistoryRevision
      ) {
        clearSeries(current);
        void rebindPoints(current, capture);
      } else invalidate(current);
    } else if (revoked) clearSeries(current);
    if (current.category && !categoryPort?.current(current.category)) clearCategory(current);
    if (current.point && !pointPort?.current(current.point)) clearPoint(current);
    if (current.rightAxis && !rightAxisPort?.current(current.rightAxis)) clearRightAxis(current);
    if (current.kind && !current.kind.current()) clearKind(current);
    if (current.direction && !directionPort?.current(current.direction)) clearDirection(current);
    if (current.grouping && !groupingPort?.current(current.grouping)) clearGrouping(current);
    if (current.lineAreaGrouping && !lineAreaGroupingPort?.current(current.lineAreaGrouping))
      clearLineAreaGrouping(current);
    if (current.renameDiscovery && !renamePort?.discoveryCurrent(current.renameDiscovery))
      clearRename(current);
    else if (current.renameCapture && !renamePort?.current(current.renameCapture))
      clearRenameCapture(current);
  }
  const unsubscribe = options.port.subscribe(() => {
    const current = session;
    if (!current || disposed) return;
    const latest = options.port.getState();
    if (
      !sameDocument(current.state, latest) ||
      ['loading', 'empty', 'disposed'].includes(latest.status)
    ) {
      close();
      return;
    }
    if (pending) return;
    reconcile(current);
  });
  return {
    presentation() {
      if (blocked()) return { enabled: false, reason: uncertainMessage };
      if (disposed || pending)
        return {
          enabled: false,
          reason: disposed ? '편집기가 종료됐습니다.' : '차트 데이터를 처리하고 있습니다.',
        };
      return options.port.presentation();
    },
    open(initial?: ChartTarget) {
      if (disposed || pending) return;
      if (blocked()) {
        notify(() => options.onStatus(uncertainMessage));
        return;
      }
      if (session) {
        session.view.focus();
        return;
      }
      const available = options.port.presentation();
      if (!available.enabled) {
        notify(() => options.onStatus(available.reason ?? '차트를 편집할 수 없습니다.'));
        return;
      }
      try {
        const targets = options.port.targets();
        const selected = initial
          ? targets.find(
              (target) => target.section === initial.section && target.wrapper === initial.wrapper,
            )
          : targets[0];
        if (!selected) throw Error('선택한 차트를 확인할 수 없습니다. 다시 선택하세요.');
        const state = options.port.getState();
        let owner: Session | undefined;
        const active = () => owner !== undefined && session === owner;
        const view = options.createView(targets, {
          onSelect: (target) => {
            if (active()) void select(target);
          },
          onApply: (
            values,
            rename,
            category,
            point,
            bounds,
            kind,
            direction,
            grouping,
            lineAreaGrouping,
          ) => {
            if (active())
              void apply(
                values,
                rename,
                category,
                point,
                bounds,
                kind,
                direction,
                grouping,
                lineAreaGrouping,
              );
          },
          ...(pointPort
            ? {
                onPointOpen: () => {
                  if (owner) openPoints(owner);
                },
                onPointSelect: (choice: ChartPointSeriesChoice | null) => {
                  if (owner) selectPointSeries(owner, choice);
                },
              }
            : {}),
          ...(categoryPort
            ? {
                onCategoryOpen: () => {
                  if (owner) openCategory(owner);
                },
              }
            : {}),
          ...(renamePort
            ? {
                onRenameSelect: (discovery: RenameDiscovery, choice: RenameChoice | null) => {
                  if (owner) selectRename(owner, discovery, choice);
                },
              }
            : {}),
          ...(seriesPort ||
          renamePort ||
          categoryPort ||
          pointPort ||
          rightAxisPort ||
          kindPort ||
          kind3DPort ||
          directionPort ||
          groupingPort ||
          lineAreaGroupingPort
            ? {
                onComposition: (composing: boolean) => {
                  if (owner && active()) owner.composing = composing;
                },
              }
            : {}),
          onDismiss: () => {
            if (active() && !owner?.composing) close(true);
          },
          ...(seriesPort
            ? {
                onPlotSelect: (
                  discovery: HwpxChartSeriesPlotDiscovery,
                  offer: ChartSeriesPlotOffer | null,
                ) => {
                  if (owner) selectPlot(owner, discovery, offer);
                },
                onSeriesDraft: (
                  capture: ChartSeriesCapture,
                  draft: ChartSeriesEditDraft | null,
                ) => {
                  if (owner) stageSeries(owner, capture, draft);
                },
              }
            : {}),
        });
        if (disposed || !sameDocument(state, options.port.getState())) {
          view.destroy();
          return;
        }
        session = owner = {
          view,
          capture: null,
          state,
          series: null,
          category: null,
          point: null,
          rightAxis: null,
          kind: null,
          direction: null,
          grouping: null,
          lineAreaGrouping: null,
          draft: null,
          discovery: null,
          plot: null,
          plotTicket: 0,
          renameTicket: 0,
          renameDiscovery: null,
          renameCapture: null,
          composing: false,
        };
        void select(selected);
      } catch (error) {
        notify(() => options.onStatus(String(error)));
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      close();
    },
  };
}
