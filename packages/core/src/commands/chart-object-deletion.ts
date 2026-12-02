import type { CommandResult, HeadlessEditor } from '../editor/create-editor.ts';
import type { EditorState, StateToken } from '../state/editor-state.ts';

export type ChartObjectDeletionTarget = Readonly<
  | { kind: 'hwp5-chart'; section: number; controlNode: number }
  | { kind: 'chart'; section: number; wrapper: number }
>;

const uint32 = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isInteger(value) &&
  value >= 0 &&
  value <= 0xffffffff &&
  !Object.is(value, -0);

export function isChartObjectDeletionAvailable(state: EditorState): boolean {
  const content = state.content as
    | { format?: unknown; readOnly?: unknown; chartObjectDeletionAvailable?: unknown }
    | null
    | undefined;
  return (
    state.status === 'ready' &&
    !state.historyRecoveryRequired &&
    state.nativeHistoryRevision !== undefined &&
    state.nativeHistoryStats?.protocolVersion === 2 &&
    state.nativeHistoryStats.poisoned !== true &&
    (content?.format === 'hwp5' || content?.format === 'hwpx') &&
    content.readOnly !== true &&
    content.chartObjectDeletionAvailable === true
  );
}

type ChartDeletionContent =
  | { format: 'hwp5'; hwp5ChartTargets?: readonly { section: number; controlNode: number }[] }
  | { format: 'hwpx'; chartTargets?: readonly { section: number; wrapper: number }[] };

/** Addresses are scoped to this snapshot and may still be refused by Native protection checks. */
export function listChartObjectDeletionTargets(
  state: EditorState,
): readonly ChartObjectDeletionTarget[] {
  if (!isChartObjectDeletionAvailable(state)) return [];
  const content = state.content as ChartDeletionContent;
  const candidates: ChartObjectDeletionTarget[] =
    content.format === 'hwp5'
      ? (content.hwp5ChartTargets ?? []).map(({ section, controlNode }) => ({
          kind: 'hwp5-chart',
          section,
          controlNode,
        }))
      : (content.chartTargets ?? []).map(({ section, wrapper }) => ({
          kind: 'chart',
          section,
          wrapper,
        }));
  const targets = new Map<string, ChartObjectDeletionTarget | null>();
  for (const target of candidates) {
    const node = target.kind === 'hwp5-chart' ? target.controlNode : target.wrapper;
    if (!uint32(target.section) || !uint32(node)) continue;
    const key = target.section + ':' + node;
    targets.set(key, targets.has(key) ? null : Object.freeze(target));
  }
  return Object.freeze(Array.from(targets.values()).filter((target) => target !== null));
}

/** Removes one currently observed chart. Native independently verifies the structural owner. */
export async function deleteChartObject(
  editor: Pick<HeadlessEditor, 'getEditorState' | 'requestExperimental'>,
  target: ChartObjectDeletionTarget,
  expected: StateToken,
): Promise<CommandResult> {
  const state = editor.getEditorState();
  if (!isChartObjectDeletionAvailable(state)) throw Error('ChartDeletionUnavailable');
  const token = state.token;
  if (
    !expected ||
    expected.editorId !== token.editorId ||
    expected.documentId !== token.documentId ||
    expected.generation !== token.generation ||
    expected.operationRevision !== token.operationRevision ||
    expected.viewRevision !== token.viewRevision
  )
    throw Error('StaleChartDeleteTarget');
  if (!target) throw Error('InvalidChartDeletionTarget');
  const { kind, section } = target;
  const content = state.content as ChartDeletionContent;
  const node =
    kind === 'hwp5-chart' && content.format === 'hwp5'
      ? target.controlNode
      : kind === 'chart' && content.format === 'hwpx'
        ? target.wrapper
        : undefined;
  if (!uint32(section) || !uint32(node)) throw Error('InvalidChartDeletionTarget');
  const owners =
    content.format === 'hwp5'
      ? content.hwp5ChartTargets?.filter(
          (row) => row.section === section && row.controlNode === node,
        )
      : content.chartTargets?.filter((row) => row.section === section && row.wrapper === node);
  if (owners?.length !== 1) throw Error('StaleChartDeleteTarget');
  const result = await editor.requestExperimental(
    { kind: 'delete-chart-object', section, objectNode: node },
    { mutation: true, token },
  );
  if (
    result.status !== 'committed-with-snapshot' &&
    result.status !== 'committed-refresh-required' &&
    result.status !== 'rejected-unapplied' &&
    result.status !== 'known-no-op' &&
    result.status !== 'handled-without-runtime'
  )
    throw Error('InvalidChartDeletionResult');
  return result as CommandResult;
}
