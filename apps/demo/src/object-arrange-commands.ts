import type { ObjectOrderPlace } from '@hwpjs/core';
import type { ObjectAlignment } from '@hwpjs/vanilla';

/** Which objects cover the selected one. */
export const OBJECT_ORDER_COMMANDS = Object.freeze({
  'object-to-front': 'front',
  'object-forward': 'forward',
  'object-backward': 'backward',
  'object-to-back': 'back',
} as const satisfies Record<string, ObjectOrderPlace>);
/** Lines up several selected objects. */
export const OBJECT_ALIGNMENT_COMMANDS = Object.freeze({
  'objects-left': 'left',
  'objects-center': 'center',
  'objects-right': 'right',
  'objects-top': 'top',
  'objects-middle': 'middle',
  'objects-bottom': 'bottom',
  'objects-same-width': 'same-width',
  'objects-same-height': 'same-height',
  'objects-same-size': 'same-size',
} as const satisfies Record<string, ObjectAlignment>);
export type ObjectOrderCommand = keyof typeof OBJECT_ORDER_COMMANDS;
export type ObjectAlignmentCommand = keyof typeof OBJECT_ALIGNMENT_COMMANDS;
export type ObjectArrangeCommand = ObjectOrderCommand | ObjectAlignmentCommand;
export const isObjectArrangeCommand = (command: string): command is ObjectArrangeCommand =>
  Object.hasOwn(OBJECT_ORDER_COMMANDS, command) ||
  Object.hasOwn(OBJECT_ALIGNMENT_COMMANDS, command);

export interface ObjectArrangeHost {
  canOrderSelectedObject?(): boolean;
  orderSelectedObject?(place: ObjectOrderPlace): boolean;
  canAlignSelectedObjects?(): boolean;
  alignSelectedObjects?(alignment: ObjectAlignment): boolean;
}
export function objectArrangeAvailability(host: ObjectArrangeHost | undefined) {
  const order = {
    enabled: host?.canOrderSelectedObject?.() === true,
    reason: '떠 있는 그림이나 도형, 차트를 고르세요.',
  };
  const align = {
    enabled: host?.canAlignSelectedObjects?.() === true,
    reason: 'Shift를 누른 채 개체를 두 개 이상 고르세요.',
  };
  return Object.fromEntries([
    ...Object.keys(OBJECT_ORDER_COMMANDS).map((command) => [command, order]),
    ...Object.keys(OBJECT_ALIGNMENT_COMMANDS).map((command) => [command, align]),
  ]) as Record<ObjectArrangeCommand, typeof order>;
}
export function arrangeObjects(
  host: ObjectArrangeHost | undefined,
  command: ObjectArrangeCommand,
): boolean {
  return Object.hasOwn(OBJECT_ORDER_COMMANDS, command)
    ? host?.orderSelectedObject?.(OBJECT_ORDER_COMMANDS[command as ObjectOrderCommand]) === true
    : host?.alignSelectedObjects?.(OBJECT_ALIGNMENT_COMMANDS[command as ObjectAlignmentCommand]) ===
        true;
}
