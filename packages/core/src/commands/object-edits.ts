import { createCommand } from './commands.ts';
import type { RuntimeMessage } from '../contracts.ts';
import type { StateToken } from '../state/editor-state.ts';
import type {
  ObjectGeometryPatch,
  ObjectGeometrySelector,
  ObjectOrderPlace,
} from './object-geometry-dto.ts';
import {
  OBJECT_ORDER_PLACES,
  checkedObjectGeometryPatch,
  checkedObjectGeometrySelector,
  ownObjectGeometryRecord,
} from '../../../../js/object-geometry-edit.mjs';

export type ObjectEdit =
  | Readonly<{
      action: 'geometry';
      selector: ObjectGeometrySelector;
      patch: ObjectGeometryPatch;
    }>
  | Readonly<{
      action: 'picture-size';
      section: number;
      node: number;
      width: number;
      height: number;
    }>
  | Readonly<{
      action: 'order';
      section: number;
      node: number;
      place: ObjectOrderPlace;
      /** The object that a single step goes past. */
      past?: number | null;
    }>
  /** The mark of an object in the text, in units of the source. */
  | Readonly<{
      action: 'remove';
      section: number;
      paragraph: number;
      startUnit: number;
      endUnit: number;
    }>;
export interface EditObjectsPayload {
  readonly token: StateToken;
  /** Undo and redo take all of them together. None stays when one is refused. */
  readonly edits: readonly ObjectEdit[];
  /** Undo and redo take these edits and the one before them together. */
  readonly undoWithPrevious?: true;
}
export const EDIT_OBJECTS_COMMAND = createCommand<EditObjectsPayload>('edit-objects');

const uint = (value: unknown) =>
  Number.isSafeInteger(value) && (value as number) >= 0 && (value as number) <= 0xffffffff;
const numbers = (record: Record<string, any>, keys: readonly string[]) => {
  if (!keys.every((key) => uint(record[key]))) throw Error('InvalidObjectEdit');
  return record;
};
function checkedEdit(value: unknown): ObjectEdit {
  const action = (value as { action?: unknown } | null)?.action;
  const own = (keys: readonly string[], optional: readonly string[] = []) =>
    ownObjectGeometryRecord(value, ['action', ...keys, ...optional], ['action', ...keys]);
  if (action === 'geometry') {
    const { selector, patch } = own(['selector', 'patch']);
    return Object.freeze({
      action,
      selector: checkedObjectGeometrySelector(selector),
      patch: checkedObjectGeometryPatch(patch),
    });
  }
  const checked =
    action === 'picture-size'
      ? numbers(own(['section', 'node', 'width', 'height']), ['section', 'node', 'width', 'height'])
      : action === 'order'
        ? numbers(own(['section', 'node', 'place'], ['past']), ['section', 'node'])
        : action === 'remove'
          ? numbers(own(['section', 'paragraph', 'startUnit', 'endUnit']), [
              'section',
              'paragraph',
              'startUnit',
              'endUnit',
            ])
          : null;
  if (
    !checked ||
    (action === 'picture-size' && !(checked.width && checked.height)) ||
    (action === 'remove' && !(checked.endUnit > checked.startUnit)) ||
    (action === 'order' &&
      (!OBJECT_ORDER_PLACES.includes(checked.place) ||
        !(checked.past === undefined || checked.past === null || uint(checked.past))))
  )
    throw Error('InvalidObjectEdit');
  return Object.freeze(checked) as ObjectEdit;
}
const LIMIT = 256;
export function captureEditObjectsPayload(value: unknown): EditObjectsPayload {
  const { token, edits, undoWithPrevious } = ownObjectGeometryRecord(
    value,
    ['token', 'edits', 'undoWithPrevious'],
    ['token', 'edits'],
  );
  if (!Array.isArray(edits) || !edits.length || edits.length > LIMIT)
    throw Error('InvalidObjectEdit');
  if (undoWithPrevious !== undefined && undoWithPrevious !== true) throw Error('InvalidObjectEdit');
  return Object.freeze({
    token: Object.freeze({ ...token }) as StateToken,
    edits: Object.freeze(edits.map(checkedEdit)),
    ...(undoWithPrevious && { undoWithPrevious }),
  });
}
export const editObjectsMessage = ({ edits, undoWithPrevious }: EditObjectsPayload) =>
  ({
    kind: 'edit-objects',
    edits,
    ...(undoWithPrevious && { undoWithPrevious }),
  }) as RuntimeMessage;
