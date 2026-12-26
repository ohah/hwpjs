import type { BlockCalculation, CellBlockEdit, ObjectChange, TableChange } from '@hwpjs/vanilla';

/** 셀 블록의 마지막 줄이나 칸에 넣는 계산식이다. */
const calculations = Object.freeze({
  'table-sum': 'SUM',
  'table-average': 'AVG',
  'table-product': 'PRODUCT',
} as const satisfies Record<string, BlockCalculation>);
const objectChanges = Object.freeze({
  'object-group': ['group'],
  'object-ungroup': ['ungroup'],
  'object-points': ['edit-points'],
  'object-turn-right': ['turn-by', 90],
  'object-turn-left': ['turn-by', -90],
  'object-flip-horizontal': ['flip-horizontal'],
  'object-flip-vertical': ['flip-vertical'],
} as const satisfies Record<string, readonly [ObjectChange, number?]>);
export type ObjectChangeCommand = keyof typeof objectChanges;
export type ExtendedEditCommand =
  | keyof typeof calculations
  | ObjectChangeCommand
  | 'table-fill'
  | TableChange;
const tableChanges: readonly string[] = [
  'table-divide',
  'table-join',
  'table-flip-rows',
  'table-flip-columns',
  'table-transpose',
] satisfies TableChange[];
export const isExtendedEditCommand = (command: string): command is ExtendedEditCommand =>
  command === 'table-fill' ||
  tableChanges.includes(command) ||
  Object.hasOwn(calculations, command) ||
  Object.hasOwn(objectChanges, command);
/** 고른 개체에 하는 일이라 단추를 눌러도 선택이 풀리지 않아야 하는 명령인지. */
export const changesObject = (command: string): boolean =>
  command === 'object-turn' || Object.hasOwn(objectChanges, command);

export interface ExtendedEditHost {
  hasCellBlock?(): boolean;
  captureCellBlockEdit?(): CellBlockEdit | null;
  /** 커서가 있는 표. 셀 블록이 없어도 된다. */
  captureTableEdit?(): CellBlockEdit | null;
  canChangeSelectedObjects?(change: ObjectChange): boolean;
  changeSelectedObjects?(change: ObjectChange, value?: number): boolean;
}
export function extendedEditAvailability(host: ExtendedEditHost | undefined) {
  const block = host?.hasCellBlock?.() ? host.captureCellBlockEdit?.() : null;
  const cells = {
    enabled: block?.writable === true,
    surfaceSelection: true,
    reason: '문서에서 연 표에서 셀 블록을 설정하세요.',
  };
  const table = {
    enabled: host?.captureTableEdit?.()?.writable === true,
    surfaceSelection: true,
    reason: '문서에서 연 표의 셀에 커서를 놓으세요.',
  };
  const object = (change: ObjectChange, reason: string) => ({
    enabled: host?.canChangeSelectedObjects?.(change) === true,
    surfaceSelection: true,
    reason,
  });
  const turn = '떠 있는 그림이나 도형을 고르세요.';
  return {
    ...Object.fromEntries(
      [...Object.keys(calculations), 'table-fill'].map((command) => [command, cells]),
    ),
    ...Object.fromEntries(tableChanges.map((command) => [command, table])),
    'object-group': object('group', 'Shift를 누른 채 떠 있는 개체를 두 개 이상 고르세요.'),
    'object-ungroup': object('ungroup', '묶인 개체를 고르세요.'),
    'object-points': object('edit-points', '돌리지 않은 다각형이나 곡선을 고르세요.'),
    'object-turn': object('turn-to', turn),
    'object-turn-right': object('turn-by', turn),
    'object-turn-left': object('turn-by', turn),
    'object-flip-horizontal': object('flip-horizontal', turn),
    'object-flip-vertical': object('flip-vertical', turn),
  } as Record<ExtendedEditCommand | 'object-turn', typeof cells>;
}
export function runExtendedEdit(
  host: ExtendedEditHost | undefined,
  command: ExtendedEditCommand,
): void {
  if (Object.hasOwn(objectChanges, command)) {
    const [change, value]: readonly [ObjectChange, number?] =
      objectChanges[command as ObjectChangeCommand];
    host?.changeSelectedObjects?.(change, value);
  } else if (tableChanges.includes(command))
    host?.captureTableEdit?.()?.changeTable(command as TableChange);
  else if (command === 'table-fill') host?.captureCellBlockEdit?.()?.fill();
  else
    host?.captureCellBlockEdit?.()?.calculate(calculations[command as keyof typeof calculations]);
}
