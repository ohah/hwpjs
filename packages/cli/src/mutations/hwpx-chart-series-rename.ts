import type { NativeEditOutcome } from '../../../../js/native-edit-outcome.mjs';
import type { OperationDocument } from '../types/native-document.ts';
import type { parseObjectReference } from '../object-reference.ts';

export interface HwpxChartSeriesRenameEdit {
  readonly series_name: {
    readonly plotNode: number;
    readonly seriesNode: number;
    readonly expected: string;
    readonly value: string;
  };
}

type HwpxDocument = Extract<OperationDocument, { format: 'hwpx' }>;
interface RenameSdk {
  supportsHwpxChartSeriesRename(): boolean;
  captureHwpxChartSeriesRename(
    section: number,
    wrapper: number,
    plotNode: number,
    seriesNode: number,
  ): { readonly name: string };
  renameHwpxChartSeries(
    capture: { readonly name: string },
    edit: { expected: string; value: string },
  ): NativeEditOutcome;
}

export function hasHwpxChartSeriesRename(edits: unknown): boolean {
  return (
    Array.isArray(edits) && edits.some((edit) => record(edit) && Object.hasOwn(edit, 'series_name'))
  );
}

const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const node = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  !Object.is(value, -0) &&
  value >= 0 &&
  value <= 0xffffffff;

export function validateHwpxChartSeriesRename(
  edits: unknown,
): HwpxChartSeriesRenameEdit['series_name'] {
  if (!Array.isArray(edits) || edits.length !== 1)
    throw new Error('HwpxChartSeriesRenameMustBeStandalone');
  const [edit] = edits;
  if (
    !record(edit) ||
    Object.keys(edit).length !== 1 ||
    !Object.hasOwn(edit, 'series_name') ||
    !record(edit.series_name)
  )
    throw new Error('InvalidHwpxChartSeriesRename');
  const payload = edit.series_name;
  const { plotNode, seriesNode, expected, value } = payload;
  if (
    Object.keys(payload).length !== 4 ||
    !['plotNode', 'seriesNode', 'expected', 'value'].every((key) => Object.hasOwn(payload, key)) ||
    !node(plotNode) ||
    !node(seriesNode) ||
    typeof expected !== 'string' ||
    !expected.isWellFormed() ||
    typeof value !== 'string' ||
    !value.isWellFormed()
  )
    throw new Error('InvalidHwpxChartSeriesRename');
  return { plotNode, seriesNode, expected, value };
}

export function requireHwpxChartSeriesRename(
  sdk: HwpxDocument['sdk'],
): asserts sdk is HwpxDocument['sdk'] & RenameSdk {
  if (
    !('supportsHwpxChartSeriesRename' in sdk) ||
    typeof sdk.supportsHwpxChartSeriesRename !== 'function' ||
    !('captureHwpxChartSeriesRename' in sdk) ||
    typeof sdk.captureHwpxChartSeriesRename !== 'function' ||
    !('renameHwpxChartSeries' in sdk) ||
    typeof sdk.renameHwpxChartSeries !== 'function' ||
    sdk.supportsHwpxChartSeriesRename() !== true
  )
    throw new Error('HwpxChartSeriesRenameUnavailable');
}

export function prepareHwpxChartSeriesRename(
  document: HwpxDocument,
  target: ReturnType<typeof parseObjectReference>,
  edits: unknown,
): () => boolean {
  const { sdk } = document;
  const { section, node: wrapper } = target;
  const { plotNode, seriesNode, expected, value } = validateHwpxChartSeriesRename(edits);
  requireHwpxChartSeriesRename(sdk);
  const revision = sdk.historyRevision();
  const capture = sdk.captureHwpxChartSeriesRename(section, wrapper, plotNode, seriesNode);
  if (capture.name !== expected) throw new Error('ChartSeriesNameExpectedMismatch');

  return () => {
    if (document.sdk !== sdk || sdk.historyRevision() !== revision)
      throw new Error('StaleChartSeriesRename');
    const outcome = sdk.renameHwpxChartSeries(capture, { expected, value });
    if (
      outcome.error ||
      ('cleanupError' in outcome && outcome.cleanupError) ||
      ('refreshRequired' in outcome && outcome.refreshRequired)
    )
      throw new Error(
        outcome.error ||
          ('cleanupError' in outcome && outcome.cleanupError) ||
          'ChartDataEditRefreshRequired',
      );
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
