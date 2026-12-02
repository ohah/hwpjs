import type { createHwpxChartSeriesStructureEditor } from '@hwpjs/core';
import type { ChartSeriesPort } from './chart-data-controller.ts';
import {
  matchesChartSeriesCategories,
  matchesChartSeriesXy,
  type ChartSeriesCapture,
} from './chart-series-draft.ts';

type CorePort = ReturnType<typeof createHwpxChartSeriesStructureEditor>;
type CoreCapture = Awaited<ReturnType<CorePort['capture'] | CorePort['captureXY']>>;

/** Maps dialog IDs to a single Core capture without exposing the SDK lease. */
export function createChartSeriesStructurePort(port: CorePort): ChartSeriesPort {
  const captures = new WeakMap<ChartSeriesCapture, CoreCapture>();
  function displayCapture(owner: CoreCapture) {
    const coordinate = 'maxAdditionalPoints' in owner;
    const minSeries = ['surfaceChart', 'surface3DChart'].includes(owner.plotKind) ? 2 : 1;
    const canRemove =
      (coordinate || (owner.plot?.canRemove ?? true)) && owner.series.length > minSeries;
    const xy = coordinate
      ? Object.freeze({
          bubble: owner.plotKind === 'bubbleChart',
          scatterStyle: owner.scatterStyle,
          minPoints: 1,
          maxPoints: owner.maxAdditionalPoints,
        })
      : undefined;
    const display = Object.freeze({
      plots: Object.freeze([
        Object.freeze({
          kind: owner.plotKind,
          canAdd: coordinate ? owner.maxAdditionalPoints > 0 : (owner.plot?.canAdd ?? true),
          ...(xy ? { xy } : {}),
          categories: Object.freeze(
            (coordinate ? [] : owner.categories).map((name, index) =>
              Object.freeze({ id: String(index), name }),
            ),
          ),
          series: Object.freeze(
            owner.series.map((row) =>
              Object.freeze({
                id: String(row.idx),
                name: row.name,
                ...('pointCount' in row ? { pointCount: row.pointCount } : {}),
                canRemove,
              }),
            ),
          ),
        }),
      ]),
    });
    captures.set(display, owner);
    return display;
  }
  return {
    async capture(chart) {
      if (port.available()) {
        try {
          return displayCapture(await port.capture(chart.target));
        } catch (error) {
          if (!(error instanceof Error && error.message === 'UnsupportedChartSeriesStructure'))
            throw error;
        }
      }
      if (!port.availableXY()) return null;
      try {
        return displayCapture(await port.captureXY(chart.target));
      } catch (error) {
        if (error instanceof Error && error.message === 'UnsupportedChartSeriesStructure')
          return null;
        throw error;
      }
    },
    async discoverPlots(chart) {
      if (!port.plotAvailable()) return null;
      try {
        return await port.discoverPlots(chart.target);
      } catch (error) {
        // Some readable charts do not have the source pairing required for structure writes.
        if (
          error instanceof Error &&
          [
            'SourceBindingMismatch',
            'UnsupportedChartSeriesStructure',
            'UnsupportedChartSeriesOrderSeam',
            'ChartSeriesPlotUnavailable',
          ].includes(error.message)
        )
          return null;
        throw error;
      }
    },
    discoveryCurrent: port.discoveryCurrent,
    async capturePlot(discovery, offer) {
      return displayCapture(await port.capturePlot(discovery, offer));
    },
    current(capture) {
      const owner = captures.get(capture);
      return owner !== undefined && port.current(owner);
    },
    async apply(capture, draft) {
      const owner = captures.get(capture);
      if (!owner || !port.current(owner))
        return {
          status: 'rejected-unapplied',
          error: '차트 계열이 바뀌었습니다. 다시 선택하세요.',
        };
      if (draft.kind === 'add') {
        if (
          !capture.plots[0].canAdd ||
          !matchesChartSeriesCategories(capture.plots[0], draft.values)
        )
          return {
            status: 'rejected-unapplied',
            error: '새 계열의 값은 현재 범주 순서와 일치해야 합니다.',
          };
        return port.apply(owner, {
          add: { name: draft.name, values: draft.values.map(({ value }) => value) },
        });
      }
      if (draft.kind === 'add-xy') {
        const plot = capture.plots[0];
        if (!plot.canAdd || !matchesChartSeriesXy(plot, draft))
          return {
            status: 'rejected-unapplied',
            error: '새 계열의 점 개수와 좌표 형식을 확인하세요.',
          };
        return port.apply(owner, {
          add: {
            name: draft.name,
            points: draft.points.map(({ x, y, size }) =>
              size === undefined ? { x, y } : { x, y, size },
            ),
          },
        });
      }
      const row = owner.series.find(({ idx }) => String(idx) === draft.seriesId);
      if (
        !row ||
        !capture.plots[0].series.some(({ id, canRemove }) => id === draft.seriesId && canRemove)
      )
        return { status: 'rejected-unapplied', error: '현재 계열을 삭제할 수 없습니다.' };
      return port.apply(owner, { remove: row.idx });
    },
    async release(capture) {
      const owner = captures.get(capture);
      if (!owner) return;
      captures.delete(capture);
      await port.release(owner);
    },
  };
}
