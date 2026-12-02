import type { HwpxChartSeriesRenamePort } from './hwpx-chart-series-rename-port.ts';
import { createHwp5ChartDataTool } from './hwp5-chart-data-tool.ts';
import { createHwpxChartSeriesStructureEditor, type HeadlessEditor } from '@hwpjs/core';
import { createChartDataPort } from './chart-data-port.ts';
import { createChartDataController } from './chart-data-controller.ts';
import { createChartSeriesStructurePort } from './chart-series-structure-port.ts';
import { chartDataViewFactory } from './chart-data-view.ts';
import type { Hwp5ChartPointUiPort } from './hwp5-chart-point-ui-port.ts';
import type { Hwp5ChartCategoryUiPort } from './hwp5-chart-category-ui-port.ts';
import type { HwpxChartBarGroupingUiPort } from './hwpx-chart-bar-grouping-ui-port.ts';
import type { HwpxChartLineAreaGroupingUiPort } from './hwpx-chart-line-area-grouping-ui-port.ts';
import type { HwpxChartBarDirectionUiPort } from './hwpx-chart-bar-direction-ui-port.ts';
import type { Convertible3DKind } from './chart-kind-change-view.ts';
import type { HwpxChartKindUiPort } from './hwpx-chart-kind-ui-port.ts';
import type { HwpxChartRightAxisUiPort } from './hwpx-chart-right-axis-ui-port.ts';
import type { HwpxChartPointUiPort } from './hwpx-chart-point-ui-port.ts';
import type { HwpxChartCategoryUiPort } from './hwpx-chart-category-ui-port.ts';
import type { Hwp5ChartSeriesUiPort } from './hwp5-chart-series-ui-port.ts';

export function createChartDataTool(options: {
  root: HTMLElement;
  editor: HeadlessEditor;
  onStatus(text: string): void;
  onPresentationChange?(): void;
  onClose(): void;
  hwp5SeriesPort?: Hwp5ChartSeriesUiPort;
  hwp5CategoryPort?: Hwp5ChartCategoryUiPort;
  hwp5PointPort?: Hwp5ChartPointUiPort;
  hwpxRenamePort?: HwpxChartSeriesRenamePort;
  hwpxCategoryPort?: HwpxChartCategoryUiPort;
  hwpxPointPort?: HwpxChartPointUiPort;
  hwpxRightAxisPort?: HwpxChartRightAxisUiPort;
  hwpxKindPort?: HwpxChartKindUiPort;
  hwpxKind3DPort?: HwpxChartKindUiPort<Convertible3DKind>;
  hwpxBarDirectionPort?: HwpxChartBarDirectionUiPort;
  hwpxBarGroupingPort?: HwpxChartBarGroupingUiPort;
  hwpxLineAreaGroupingPort?: HwpxChartLineAreaGroupingUiPort;
}) {
  const hwpx = createChartDataController({
    ...options,
    port: createChartDataPort(options.editor),
    renamePort: options.hwpxRenamePort,
    categoryPort: options.hwpxCategoryPort,
    pointPort: options.hwpxPointPort,
    rightAxisPort: options.hwpxRightAxisPort,
    kindPort: options.hwpxKindPort,
    kind3DPort: options.hwpxKind3DPort,
    directionPort: options.hwpxBarDirectionPort,
    groupingPort: options.hwpxBarGroupingPort,
    lineAreaGroupingPort: options.hwpxLineAreaGroupingPort,
    seriesPort: createChartSeriesStructurePort(
      createHwpxChartSeriesStructureEditor(options.editor),
    ),
    createView: chartDataViewFactory(options.root),
  });
  const hwp5 = createHwp5ChartDataTool({
    ...options,
    seriesPort: options.hwp5SeriesPort,
    categoryPort: options.hwp5CategoryPort,
    pointPort: options.hwp5PointPort,
  });
  const isHwp5 = () =>
    (options.editor.getEditorState().content as { format?: string } | undefined)?.format === 'hwp5';
  return {
    presentation: () => (isHwp5() ? hwp5.presentation() : hwpx.presentation()),
    open(target?: { section: number; wrapper: number } | { section: number; controlNode: number }) {
      if (isHwp5()) {
        if (target && !('controlNode' in target)) {
          options.onStatus('선택한 차트가 바뀌었습니다. 다시 선택하세요.');
          return;
        }
        void hwp5.open(target);
        return;
      }
      if (target && !('wrapper' in target)) {
        options.onStatus('선택한 차트가 바뀌었습니다. 다시 선택하세요.');
        return;
      }
      hwpx.open(target);
    },
    dispose() {
      hwpx.dispose();
      hwp5.dispose();
    },
  };
}
