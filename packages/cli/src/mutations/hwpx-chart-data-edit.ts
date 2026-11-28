import { readDocumentModel } from '../document-model.ts';
import { findObject } from '../document-objects.ts';
import type { parseObjectReference } from '../object-reference.ts';
import type { OperationDocument } from '../types/native-document.ts';

export interface HwpxChartPointEdit {
  readonly point: number;
  readonly expected: string;
  readonly value: string;
}

const pointKinds = new Set([
  'numeric_cache',
  'numeric_literal',
  'string_cache',
  'string_literal',
  'multilevel_cache',
]);
const record = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

export function validateHwpxChartPointEdits(edits: unknown): HwpxChartPointEdit[] {
  if (!Array.isArray(edits) || !edits.length) throw new Error('InvalidHwpxChartPointEdits');
  const seen = new Set<number>();
  return Array.from(edits, (edit: unknown) => {
    if (
      !record(edit) ||
      Object.keys(edit).length !== 3 ||
      !['point', 'expected', 'value'].every((key) => Object.hasOwn(edit, key)) ||
      typeof edit.point !== 'number' ||
      !Number.isInteger(edit.point) ||
      Object.is(edit.point, -0) ||
      edit.point < 0 ||
      edit.point > 0xffffffff ||
      typeof edit.expected !== 'string' ||
      typeof edit.value !== 'string' ||
      !edit.expected.isWellFormed() ||
      !edit.value.isWellFormed()
    )
      throw new Error('InvalidHwpxChartPointEdit');
    if (seen.has(edit.point)) throw new Error('DuplicateChartPointEdit');
    seen.add(edit.point);
    return { point: edit.point, expected: edit.expected, value: edit.value };
  });
}

function checkedSnapshot(snapshot: unknown, section: number, wrapper: number) {
  if (!record(snapshot) || !record(snapshot.pair) || !record(snapshot.values))
    throw new Error('InvalidHwpxChartPointSnapshot');
  const { pair, values } = snapshot;
  if (
    pair.section_ordinal !== section ||
    pair.wrapper_node !== wrapper ||
    typeof pair.chart_path !== 'string' ||
    !pair.chart_path ||
    typeof pair.ole_path !== 'string' ||
    !pair.ole_path ||
    pair.chart_path === pair.ole_path ||
    typeof pair.declared_external !== 'boolean' ||
    !Array.isArray(pair.section_sha256) ||
    pair.section_sha256.length !== 32 ||
    !pair.section_sha256.every(
      (byte: unknown) =>
        typeof byte === 'number' && Number.isInteger(byte) && byte >= 0 && byte <= 255,
    ) ||
    !Array.isArray(values.points)
  )
    throw new Error('InvalidHwpxChartPointSnapshot');
  const points = (values.points as unknown[]).map((point) => {
    if (
      !record(point) ||
      typeof point.kind !== 'string' ||
      !pointKinds.has(point.kind) ||
      typeof point.value !== 'string'
    )
      throw new Error('InvalidHwpxChartPointSnapshot');
    return { kind: point.kind, value: point.value };
  });
  return {
    points,
    pair: JSON.stringify([
      pair.chart_path,
      pair.ole_path,
      pair.section_sha256,
      pair.declared_external,
    ]),
  };
}

export async function prepareHwpxChartDataEdit(
  document: Extract<OperationDocument, { format: 'hwpx' }>,
  target: ReturnType<typeof parseObjectReference>,
  operation: { reference: string; edits: unknown },
): Promise<() => boolean> {
  const { sdk, sectionCount, sourceSha256, format } = document;
  const { section, node: wrapper } = target;
  const revision = sdk.historyRevision();
  const model = await readDocumentModel({ format, sourceSha256, sectionCount, sdk });
  findObject(model, operation.reference, target);
  if (sdk.historyRevision() !== revision) throw new Error('StaleChartBatch');

  const edits = validateHwpxChartPointEdits(operation.edits);
  const before = checkedSnapshot(sdk.chartPoints(section, wrapper), section, wrapper);
  const expected = before.points.map((point) => ({ ...point }));
  for (const edit of edits) {
    const point = expected[edit.point];
    if (point?.value !== edit.expected) throw new Error('ChartPointExpectedMismatch');
    point.value = edit.value;
  }

  return () => {
    if (document.sdk !== sdk || sdk.historyRevision() !== revision)
      throw new Error('StaleChartBatch');
    // Native stages a checked save of both representations before publishing this batch.
    sdk.setChartPoints(
      section,
      wrapper,
      edits.map(({ point, value }) => ({ point, value })),
    );
    const after = checkedSnapshot(sdk.chartPoints(section, wrapper), section, wrapper);
    if (
      after.pair !== before.pair ||
      after.points.length !== expected.length ||
      after.points.some((point, index) => {
        const want = expected[index];
        return point.value !== want.value || point.kind !== want.kind;
      })
    )
      throw new Error('HwpxChartPointReadbackMismatch');
    return edits.some(({ expected, value }) => expected !== value);
  };
}
