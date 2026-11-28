import {
  captureHwp5LiteralEdits,
  checkedHwp5LiteralEdits,
} from '../../../../js/hwp5-chart-literal-edit.mjs';
import type { Hwp5ChartLiteralEdit } from '../../../core/src/commands/hwp5-chart-data.ts';
import { readHwp5ChartObjectDetail } from '../../../document/src/hwp5-chart-object-detail.ts';
import { readDocumentModel } from '../document-model.ts';
import { findObject } from '../document-objects.ts';
import { parseObjectReference } from '../object-reference.ts';
import type { Hwp5ChartCanvasProvider, OperationDocument } from '../types/native-document.ts';

export interface ChartDataEditOperation {
  readonly kind: 'chart-data-edit';
  readonly reference: string;
  readonly edits: readonly Hwp5ChartLiteralEdit[];
}

function chartReference(reference: unknown, sourceSha256?: string) {
  const target = parseObjectReference(reference, { format: 'hwp5', sourceSha256 });
  if (target.kind !== 'drawing') throw new Error('ExpectedHwp5ChartDrawingReference');
  return target;
}

export function validateChartDataEdit(reference: unknown, edits: unknown): void {
  chartReference(reference);
  if (!captureHwp5LiteralEdits(edits).length) throw new Error('EmptyChartLiteralEdits');
}

export function requireChartDataEdit(
  document: OperationDocument,
  operation: ChartDataEditOperation,
  provider?: Hwp5ChartCanvasProvider,
): asserts document is Extract<OperationDocument, { format: 'hwp5' }> {
  if (document.format !== 'hwp5') throw new Error('ChartDataEditFormatMismatch');
  chartReference(operation.reference, document.sourceSha256);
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
): Promise<() => Promise<boolean>> {
  requireChartDataEdit(document, operation, provider);
  const { sdk, sectionCount, sourceSha256, format } = document;
  if (sdk.historyStats().protocolVersion !== 2) throw new Error('HistoryV2Required');
  const target = chartReference(operation.reference, sourceSha256);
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

  const edits = checkedHwp5LiteralEdits(operation.edits, capture.profile, capture.literals);
  for (const edit of edits) {
    if ('coordinate' in edit) continue; // The SDK validator checked the selected axis.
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
