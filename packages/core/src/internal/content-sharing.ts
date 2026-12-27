import { movedBack, movedParagraphs } from '../../../../web/preview/moved-paragraphs.mjs';
import { isPlainObservation, renumberedObservation } from '../state/owned.ts';

/**
 * Two display contents that follow each other are almost the same: a letter changes one paragraph of
 * ten thousand. The worker sends what differs, and both sides keep the unchanged parts as the same
 * objects, so that nobody after them copies, compares or lays them out again.
 */
export type ContentPatch =
  | { readonly value: unknown }
  /** One after the other. */
  | { readonly steps: readonly ContentPatch[] }
  | { readonly items: readonly (readonly [number, ContentPatch])[] }
  | { readonly splice: ArraySplice }
  | {
      /** Paragraphs came or went, and these other fields only name them by their new numbers. */
      readonly moved?: MovedFields;
      readonly fields: readonly (readonly [string, ContentPatch])[];
      readonly removed?: readonly string[];
    };
export interface MovedFields {
  /** The number of the last paragraph that keeps its own. */
  readonly last: number;
  readonly shift: number;
  readonly names: readonly string[];
}

/** Items that came in or went, and those behind them, which mostly just count one up or down. */
export interface ArraySplice {
  readonly at: number;
  readonly removed: number;
  readonly inserted: readonly unknown[];
  /** Runs of items behind the change, and the numbers in them that moved along with their place. */
  readonly moves: readonly (readonly [start: number, count: number, keys: readonly string[]])[];
  /** What else changed, by the place in the result. */
  readonly items: readonly (readonly [number, ContentPatch])[];
}
/** Shorter lists are sent whole. */
const SPLICE_LENGTH = 64;

const plain = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const field = (value: Record<string, unknown>, key: string) => {
  if (isPlainObservation(value)) return value[key];
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  // Buffers of an owned observation sit behind a getter that copies them. They are sent as they are.
  return descriptor && 'value' in descriptor ? descriptor.value : undefined;
};

const ORDINAL = /문단 (\d+)/;
const moveText = (text: string, shift: number) =>
  text.replace(ORDINAL, (_, ordinal: string) => `문단 ${Number(ordinal) + shift}`);

/** The numbers of an item that differ by just as much as its place does, and the text naming one. */
function movedKeys(before: unknown, after: unknown, shift: number): string[] {
  if (!plain(before) || !plain(after)) return [];
  return Object.keys(after).filter((key) => {
    const [old, value] = [field(before, key), field(after, key)];
    if (typeof value === 'number')
      return typeof old === 'number' && Number.isSafeInteger(value) && value - old === shift;
    return (
      typeof value === 'string' &&
      typeof old === 'string' &&
      value !== old &&
      moveText(old, shift) === value
    );
  });
}
function moveItem(item: unknown, keys: readonly string[], shift: number): unknown {
  if (!keys.length) return item;
  if (!plain(item)) throw Error('InvalidContentPatch');
  const move = (value: unknown) => {
    if (typeof value === 'number') return value + shift;
    if (typeof value === 'string') return moveText(value, shift);
    throw Error('InvalidContentPatch');
  };
  // What both sides own already stays theirs, so nobody copies it again.
  const owned = renumberedObservation(item, keys, move);
  if (owned) return owned;
  const result: Record<string, unknown> = { ...item };
  for (const key of keys) result[key] = move(field(item, key));
  return result;
}

/**
 * Two lists of different length. A paragraph is split or joined at one place, and everything
 * behind it is the same but for its number.
 */
function spliceArrays(before: readonly unknown[], after: readonly unknown[]): ContentPatch {
  const shift = after.length - before.length,
    shorter = Math.min(before.length, after.length);
  if (shorter < SPLICE_LENGTH || Math.abs(shift) > shorter / 4) return { value: after };
  const items: [number, ContentPatch][] = [];
  let head = 0;
  while (head < shorter) {
    const patch = diffContent(before[head], after[head]);
    if (patch) {
      items.push([head, patch]);
      break;
    }
    head++;
  }
  const at = Math.min(head + 1, shorter),
    inserted = after.slice(at, at + Math.max(0, shift));
  const moves: [number, number, readonly string[]][] = [];
  for (let index = at + inserted.length; index < after.length; index++) {
    const old = before[index - shift],
      keys = movedKeys(old, after[index], shift);
    const last = moves.at(-1);
    if (last && last[2].length === keys.length && last[2].every((key, at) => key === keys[at]))
      last[1]++;
    else moves.push([index, 1, keys]);
    const patch = diffContent(old, after[index], new Set(keys));
    if (patch) items.push([index, patch]);
    if (items.length > 16 && items.length > after.length / 2) return { value: after };
  }
  return { splice: { at, removed: Math.max(0, -shift), inserted, moves, items } };
}

/** Null for equal values. Buffers, maps and the like are never equal. */
export function diffContent(
  before: unknown,
  after: unknown,
  except?: ReadonlySet<string>,
): ContentPatch | null {
  if (Object.is(before, after)) return null;
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length !== after.length) return spliceArrays(before, after);
    const items: [number, ContentPatch][] = [];
    for (let index = 0; index < after.length; index++) {
      const patch = diffContent(before[index], after[index]);
      if (patch) items.push([index, patch]);
      // Most of it is new, so the parts would only be longer than the whole.
      if (items.length > 16 && items.length > after.length / 2) return { value: after };
    }
    return items.length ? { items } : null;
  }
  if (!plain(before) || !plain(after)) return { value: after };
  const keys = Object.keys(after);
  const fields: [string, ContentPatch][] = [];
  for (const key of keys) {
    if (except?.has(key)) continue;
    const patch = Object.hasOwn(before, key)
      ? diffContent(field(before, key), after[key])
      : { value: after[key] };
    if (patch) fields.push([key, patch]);
  }
  const removed = Object.keys(before).filter((key) => !Object.hasOwn(after, key));
  if (!fields.length && !removed.length) return null;
  return removed.length ? { fields, removed } : { fields };
}

export function applyContentPatch(before: unknown, patch: ContentPatch): unknown {
  if ('value' in patch) return patch.value;
  if ('steps' in patch) {
    let value = before;
    for (const step of patch.steps) value = applyContentPatch(value, step);
    return value;
  }
  if ('items' in patch) {
    if (!Array.isArray(before)) throw Error('InvalidContentPatch');
    const result = before.slice();
    for (const [index, item] of patch.items) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= result.length)
        throw Error('InvalidContentPatch');
      result[index] = applyContentPatch(before[index], item);
    }
    return result;
  }
  if ('splice' in patch) {
    if (!Array.isArray(before)) throw Error('InvalidContentPatch');
    const { at, removed, inserted, moves, items } = patch.splice,
      shift = inserted.length - removed;
    if (![at, removed].every((value) => Number.isSafeInteger(value) && value >= 0))
      throw Error('InvalidContentPatch');
    if (at + removed > before.length) throw Error('InvalidContentPatch');
    const result: unknown[] = [...before.slice(0, at), ...inserted];
    for (const [start, count, keys] of moves) {
      if (start !== result.length || !Number.isSafeInteger(count) || count < 1)
        throw Error('InvalidContentPatch');
      for (let index = start; index < start + count; index++) {
        if (index - shift >= before.length) throw Error('InvalidContentPatch');
        result.push(moveItem(before[index - shift], keys, shift));
      }
    }
    if (result.length !== before.length + shift) throw Error('InvalidContentPatch');
    for (const [index, item] of items) {
      if (!Number.isSafeInteger(index) || index < 0 || index >= result.length)
        throw Error('InvalidContentPatch');
      result[index] = applyContentPatch(result[index], item);
    }
    return result;
  }
  if (!plain(before) || !Array.isArray(patch.fields)) throw Error('InvalidContentPatch');
  const result: Record<string, unknown> = { ...before };
  if (patch.moved)
    for (const name of patch.moved.names)
      result[name] = movedParagraphs(field(before, name), name, patch.moved);
  for (const key of patch.removed ?? []) delete result[key];
  for (const [key, value] of patch.fields)
    result[key] = applyContentPatch(field(before, key), value);
  return result;
}

/**
 * What turns the content after a patch back into the one before it. It holds the parts that went
 * away, and no copy of those that only counted on.
 */
export function invertContentPatch(
  before: unknown,
  after: unknown,
  patch: ContentPatch,
): ContentPatch {
  if ('value' in patch) return { value: before };
  if ('steps' in patch) {
    const states = [before];
    for (const step of patch.steps.slice(0, -1))
      states.push(applyContentPatch(states.at(-1), step));
    return {
      steps: patch.steps
        .map((step, index) => invertContentPatch(states[index], states[index + 1] ?? after, step))
        .reverse(),
    };
  }
  if ('items' in patch) {
    if (!Array.isArray(before) || !Array.isArray(after)) throw Error('InvalidContentPatch');
    return {
      items: patch.items.map(([index, item]) => [
        index,
        invertContentPatch(before[index], after[index], item),
      ]),
    };
  }
  if ('splice' in patch) {
    if (!Array.isArray(before) || !Array.isArray(after)) throw Error('InvalidContentPatch');
    const { at, removed, inserted, moves, items } = patch.splice,
      shift = inserted.length - removed;
    return {
      splice: {
        at,
        removed: inserted.length,
        inserted: before.slice(at, at + removed),
        moves: moves.map(([start, count, keys]) => [start - shift, count, keys]),
        // An item among the new ones goes with them.
        items: items
          .filter(([index]) => index < at || index >= at + inserted.length)
          .map(([index, item]) => {
            const place = index < at ? index : index - shift;
            return [place, invertContentPatch(before[place], after[index], item)];
          }),
      },
    };
  }
  if (!plain(before) || !plain(after)) throw Error('InvalidContentPatch');
  const added = patch.fields.map(([key]) => key).filter((key) => !Object.hasOwn(before, key));
  const fields: [string, ContentPatch][] = [];
  for (const [key, item] of patch.fields)
    if (Object.hasOwn(before, key))
      fields.push([key, invertContentPatch(field(before, key), field(after, key), item)]);
  for (const key of patch.removed ?? []) fields.push([key, { value: field(before, key) }]);
  return {
    ...(patch.moved ? { moved: movedBack(patch.moved) } : {}),
    fields,
    ...(added.length ? { removed: added } : {}),
  };
}

/** A whole document. A window of one, or a part that is merged later, stands for itself. */
export const isSharedContent = (content: unknown): content is Record<string, unknown> =>
  plain(content) &&
  Array.isArray(field(content, 'paragraphs')) &&
  !Object.hasOwn(content, 'viewKind') &&
  !content.window;
