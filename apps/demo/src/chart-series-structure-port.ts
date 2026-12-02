import type { createHwpxChartSeriesStructureEditor } from '@hwpjs/core';
import type { ChartSeriesPort } from './chart-data-controller.ts';
import { matchesChartSeriesCategories, type ChartSeriesCapture } from './chart-series-draft.ts';

type CorePort = ReturnType<typeof createHwpxChartSeriesStructureEditor>;
type CoreCapture = Awaited<ReturnType<CorePort['capture']>>;

/** Maps dialog IDs to a single Core capture without exposing the SDK lease. */
export function createChartSeriesStructurePort(port: CorePort): ChartSeriesPort {
  const captures = new WeakMap<ChartSeriesCapture, CoreCapture>();
  return {
    async capture(chart) {
      if (!port.available()) return null;
      let owner: CoreCapture;
      try {
        owner = await port.capture(chart.target);
      } catch (error) {
        // Point editing has its own source contract. Multi-plot charts can
        // edit existing values even when the series structure is ineligible.
        if (error instanceof Error && error.message === 'UnsupportedChartSeriesStructure')
          return null;
        throw error;
      }
      const display = Object.freeze({
        plots: Object.freeze([
          Object.freeze({
            kind: owner.plotKind,
            canAdd: true,
            categories: Object.freeze(
              owner.categories.map((name, index) => Object.freeze({ id: String(index), name })),
            ),
            series: Object.freeze(
              owner.series.map(({ idx, name }) =>
                Object.freeze({ id: String(idx), name, canRemove: owner.series.length > 1 }),
              ),
            ),
          }),
        ]),
      });
      captures.set(display, owner);
      return display;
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
        if (!matchesChartSeriesCategories(capture.plots[0], draft.values))
          return {
            status: 'rejected-unapplied',
            error: '새 계열의 값은 현재 범주 순서와 일치해야 합니다.',
          };
        return port.apply(owner, {
          add: { name: draft.name, values: draft.values.map(({ value }) => value) },
        });
      }
      const row = owner.series.find(({ idx }) => String(idx) === draft.seriesId);
      if (!row || owner.series.length < 2)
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
