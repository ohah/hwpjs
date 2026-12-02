import {
  captureHwp5LiteralEdits,
  checkedHwp5LiteralEdits,
} from '../../../../js/hwp5-chart-literal-edit.mjs';
import type { Hwp5ChartLiteralEdit } from '../../../core/src/commands/hwp5-chart-data.ts';
import { readHwp5ChartObjectDetail } from '../../../document/src/hwp5-chart-object-detail.ts';
import { readDocumentModel } from '../document-model.ts';
import { findObject } from '../document-objects.ts';
import {
  prepareHwpxChartDataEdit,
  validateHwpxChartPointEdits,
  type HwpxChartPointEdit,
} from './hwpx-chart-data-edit.ts';
import {
  hasHwpxChartSeriesRename,
  prepareHwpxChartSeriesRename,
  requireHwpxChartSeriesRename,
  validateHwpxChartSeriesRename,
  type HwpxChartSeriesRenameEdit,
} from './hwpx-chart-series-rename.ts';
import { parseObjectReference } from '../object-reference.ts';
import type { Hwp5ChartCanvasProvider, OperationDocument } from '../types/native-document.ts';

export interface ChartDataEditOperation {
  readonly kind: 'chart-data-edit';
  readonly reference: string;
  readonly edits: readonly (
    | Hwp5ChartLiteralEdit
    | HwpxChartPointEdit
    | HwpxChartSeriesRenameEdit
  )[];
}

function chartReference(reference: unknown, sourceSha256?: string) {
  const target = parseObjectReference(reference, { sourceSha256 });
  if (target.format === 'hwp5' && target.kind !== 'drawing')
    throw new Error('ExpectedHwp5ChartDrawingReference');
  if (target.format === 'hwpx' && target.kind !== 'chart')
    throw new Error('ExpectedHwpxChartReference');
  return target;
}

export function validateChartDataEdit(reference: unknown, edits: unknown): void {
  if (chartReference(reference).format === 'hwpx') {
    if (hasHwpxChartSeriesRename(edits)) validateHwpxChartSeriesRename(edits);
    else validateHwpxChartPointEdits(edits);
    return;
  }
  if (!captureHwp5LiteralEdits(edits).length) throw new Error('EmptyChartLiteralEdits');
}

export function chartDataEditNeedsCanvas(operation: ChartDataEditOperation): boolean {
  return chartReference(operation.reference).format === 'hwp5';
}

export function requireChartDataEdit(
  document: OperationDocument,
  operation: ChartDataEditOperation,
  provider?: Hwp5ChartCanvasProvider,
): void {
  const target = chartReference(operation.reference, document.sourceSha256);
  if (document.format !== target.format) throw new Error('ChartDataEditFormatMismatch');
  if (document.format === 'hwpx') {
    const { sdk } = document;
    if (hasHwpxChartSeriesRename(operation.edits)) {
      requireHwpxChartSeriesRename(sdk);
      return;
    }
    if (
      typeof sdk.chartPoints !== 'function' ||
      typeof sdk.setChartPoints !== 'function' ||
      typeof sdk.chartPointBatchLimits !== 'function'
    )
      throw new Error('HwpxChartBatchEditAbiUnavailable');
    sdk.chartPointBatchLimits();
    return;
  }
  if (typeof provider?.createCanvas !== 'function')
    throw new Error('Hwp5ChartCanvasProviderUnavailable');
  const { sdk } = document;
  if (
    sdk.supportsHwp5ChartLiteralEditAbi?.() !== true ||
    typeof sdk.captureHwp5ChartData !== 'function' ||
    typeof sdk.isHwp5ChartDataCurrent !== 'function' ||
    typeof sdk.editHwp5ChartData !== 'function' ||
    typeof sdk.historyStats !== 'function'
  )
    throw new Error('Hwp5ChartLiteralEditUnavailable');
}

export async function prepareChartDataEdit(
  document: OperationDocument,
  operation: ChartDataEditOperation,
  provider?: Hwp5ChartCanvasProvider,
): Promise<() => boolean | Promise<boolean>> {
  requireChartDataEdit(document, operation, provider);
  const target = chartReference(operation.reference, document.sourceSha256);
  if (document.format === 'hwpx')
    return hasHwpxChartSeriesRename(operation.edits)
      ? prepareHwpxChartSeriesRename(document, target, operation.edits)
      : prepareHwpxChartDataEdit(document, target, operation);
  const { sdk, sectionCount, sourceSha256, format } = document;
  if (sdk.historyStats().protocolVersion !== 2) throw new Error('HistoryV2Required');
  const model = await readDocumentModel({ format, sourceSha256, sectionCount, sdk });
  const block = findObject(model, operation.reference, target);
  const result = readHwp5ChartObjectDetail(sdk, target, block);
  if (result.state !== 'available') throw new Error(result.reason);
  const capture = sdk.captureHwp5ChartData(target.section, result.detail.owner.control_node);
  if (
    capture.section !== target.section ||
    capture.controlNode !== result.detail.owner.control_node ||
    capture.historyRevision !== result.detail.history_revision ||
    !sdk.isHwp5ChartDataCurrent(capture)
  )
    throw new Error('StaleChartLiteralCapture');

  const edits = checkedHwp5LiteralEdits(
    operation.edits,
    capture.profile,
    capture.literals,
    capture.seriesRenameAvailable,
  );
  for (const edit of edits) {
    if ('coordinate' in edit || 'series_name' in edit) continue; // The SDK checked the expected source.
    const matches =
      'category' in edit
        ? capture.literals.categories[edit.category.category] === edit.category.expected
        : capture.literals.series[edit.value.series]?.values[edit.value.category] ===
          edit.value.expected;
    if (!matches) throw new Error('ChartLiteralExpectedMismatch');
  }

  return async () => {
    if (document.sdk !== sdk || !sdk.isHwp5ChartDataCurrent(capture))
      throw new Error('StaleChartLiteralCapture');
    const outcome = await sdk.editHwp5ChartData(capture, edits);
    if (outcome.error || outcome.cleanupError || outcome.refreshRequired)
      throw new Error(outcome.error || outcome.cleanupError || 'ChartDataEditRefreshRequired');
    if (outcome.nativeCode === 1 && outcome.application === 'applied' && outcome.changed === true)
      return true;
    if (
      outcome.nativeCode === 2 &&
      outcome.application === 'unapplied' &&
      outcome.changed === false
    )
      return false;
    throw new Error('ChartDataEditNotCommitted');
  };
}
