import type { HeadlessEditor } from '@hwpjs/core';
import type { CellBlockReach } from '@hwpjs/vanilla';
import type { ActionAvailability, DemoCommand } from './shell-contract.ts';
import { blockEndRow, blockInsertionPresentation } from './block-insertion.ts';
import { DEMO_COMMAND_REGISTRY } from './command-support.ts';
import { generatedTableGridCommands } from './generated-table-grid-port.ts';

/** 고른 셀의 글과 문단에 함께 적용하는 명령. 대상은 captureSelectionFormatting이 정한다. */
const formats = (command: DemoCommand) =>
  DEMO_COMMAND_REGISTRY[command].category === '서식' &&
  command !== 'format-copy' &&
  !insertions.has(command);
/** 고른 셀이나 그 셀이 걸친 줄·칸, 또는 표 전체에 적용하는 명령. */
const table: readonly string[] = [
  'table-cell-properties',
  'table-cell-appearance',
  'table-cell-background',
  'table-cell-border',
  'table-cell-picture',
  'delete-original-table',
  ...generatedTableGridCommands,
];
/** 블록을 풀고 마지막 셀의 글 끝에 넣는 명령. */
const insertions: ReadonlySet<string> = new Set([
  'insert-image',
  'insert-table',
  'insert-chart',
  'insert-equation',
  'insert-shape',
  'insert-footnote',
  'insert-endnote',
  'insert-document',
  'insert-band',
  'insert-link',
  'insert-click-field',
  'insert-symbol',
  'insert-comment',
  'insert-bookmark',
  'cross-reference',
  'insert-caption',
  'restart-paragraph-number',
]);
export interface CellBlockHost {
  hasCellBlock?(): boolean;
  getCellBlockReach?(): CellBlockReach | null;
}
export const closesCellBlock = (command: string): boolean => insertions.has(command);

/**
 * 셀 블록에서 쓸 수 있는 명령이면 그 상태, 아니면 null. base는 블록의 숨은 커서로 판정한 값이라,
 * 넣는 명령은 블록이 풀린 뒤 한 번 더 확인한다.
 */
export function cellBlockAvailability(
  command: DemoCommand,
  base: ActionAvailability | undefined,
  state: Pick<ReturnType<HeadlessEditor['getEditorState']>, 'status' | 'content'>,
  host: CellBlockHost | undefined,
): ActionAvailability | null {
  if (!base) return null;
  // 줄과 칸은 블록을 풀고 셀마다 다시 판정하며 바꾼다.
  if ((generatedTableGridCommands as readonly string[]).includes(command)) {
    const content = state.content as { readOnly?: boolean; sourceTableGridAvailable?: boolean };
    return host?.getCellBlockReach?.() && content?.sourceTableGridAvailable && !content.readOnly
      ? { enabled: true, surfaceSelection: true }
      : base;
  }
  if (formats(command) || table.includes(command))
    return base.enabled ? { ...base, surfaceSelection: true } : base;
  if (!insertions.has(command)) return null;
  const end = host?.getCellBlockReach?.()?.end;
  if (!end) return null;
  if (base.enabled) return { ...base, surfaceSelection: true };
  const row = blockEndRow(state, { anchor: { ...end, unit: -1 }, focus: end });
  return blockInsertionPresentation(command, base, row) ?? null;
}
