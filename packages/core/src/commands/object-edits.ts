import { createCommand } from './commands.ts';
import type { RuntimeMessage } from '../contracts.ts';
import type { StateToken } from '../state/editor-state.ts';
import type { ControlInsertOptions } from './control-insert-dto.ts';
import type {
  ObjectGeometryPatch,
  ObjectGeometrySelector,
  ObjectOrderPlace,
  SectionRewriteAction,
} from './object-geometry-dto.ts';
import {
  OBJECT_ORDER_PLACES,
  checkedObjectGeometryPatch,
  checkedObjectGeometrySelector,
  ownObjectGeometryRecord,
} from '../../../../js/object-geometry-edit.mjs';
import { checkedControlInsertOptions } from '../../../../js/control-insert.mjs';
import { checkedSectionRewrite, SECTION_REWRITE_VALUES } from '../../../../js/section-rewrite.mjs';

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
  /** The sizes of cells that a file keeps, in HWPUNIT. */
  | Readonly<{
      action: 'cell-sizes';
      cells: readonly Readonly<{
        section: number;
        listNode: number;
        width: number;
        height: number;
      }>[];
    }>
  /** The mark of an object in the text, in units of the source. */
  | Readonly<{
      action: 'remove';
      section: number;
      paragraph: number;
      startUnit: number;
      endUnit: number;
    }>
  /** Text in place of a range, in units of the source. Calculations that read it follow. */
  | Readonly<{
      action: 'text';
      section: number;
      paragraph: number;
      startUnit: number;
      endUnit: number;
      text: string;
    }>
  /** What goes into the text, at a unit of the source. */
  | Readonly<{
      action: 'insert';
      section: number;
      paragraph: number;
      unit: number;
      options: ControlInsertOptions;
    }>
  /** Divide or join tables, turn an object, or make or take apart a group. */
  | Readonly<{
      action: 'rewrite';
      change: SectionRewriteAction;
      section: number;
      node: number;
      /** The first row of the second table, or degrees clockwise. */
      value?: number;
      /** The objects of a new group and their places in it, in HWPUNIT. */
      members?: readonly Readonly<{ node: number; x: number; y: number }>[];
      /** The size of an object before it turns. */
      width?: number;
      height?: number;
      /** Distances, the side that a new size leaves alone, or the brightness and the contrast. */
      x?: number;
      y?: number;
      /** Of a shadow, a line or a fill, as 0xRRGGBB. */
      color?: number;
      /** Of the lines of a pattern, or where a gradient ends. */
      second?: number;
      /** An object inside the group `node`. */
      inside?: number;
      /** The points of a polygon or a curve in their new box. */
      points?: readonly (readonly number[])[];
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
  if (action === 'rewrite') {
    const edit = own(['change', 'section', 'node'], SECTION_REWRITE_VALUES);
    const { change, action: _action, ...request } = edit;
    // The revision is that of the worker. Any number passes the check.
    checkedSectionRewrite({ ...request, action: change, historyRevision: 0 });
    return Object.freeze(edit) as ObjectEdit;
  }
  if (action === 'cell-sizes') {
    const { cells } = own(['cells']);
    if (!Array.isArray(cells) || !cells.length || cells.length > 4096)
      throw Error('InvalidObjectEdit');
    const keys = ['section', 'listNode', 'width', 'height'];
    return Object.freeze({
      action,
      cells: Object.freeze(
        cells.map((cell) => Object.freeze(numbers(ownObjectGeometryRecord(cell, keys), keys))),
      ),
    }) as ObjectEdit;
  }
  if (action === 'insert') {
    const edit = numbers(own(['section', 'paragraph', 'unit', 'options']), [
      'section',
      'paragraph',
      'unit',
    ]);
    return Object.freeze({
      ...edit,
      options: checkedControlInsertOptions(edit.options),
    }) as ObjectEdit;
  }
  if (action === 'text') {
    const edit = numbers(own(['section', 'paragraph', 'startUnit', 'endUnit', 'text']), [
      'section',
      'paragraph',
      'startUnit',
      'endUnit',
    ]);
    if (typeof edit.text !== 'string' || edit.endUnit < edit.startUnit)
      throw Error('InvalidObjectEdit');
    return Object.freeze(edit) as ObjectEdit;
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
const LIMIT = 1024;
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
