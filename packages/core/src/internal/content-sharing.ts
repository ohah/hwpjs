/**
 * Two display contents that follow each other are almost the same: a letter changes one paragraph of
 * ten thousand. The worker sends what differs, and both sides keep the unchanged parts as the same
 * objects, so that nobody after them copies, compares or lays them out again.
 */
export type ContentPatch =
  | { readonly value: unknown }
  | { readonly items: readonly (readonly [number, ContentPatch])[] }
  | {
      readonly fields: readonly (readonly [string, ContentPatch])[];
      readonly removed?: readonly string[];
    };

const plain = (value: unknown): value is Record<string, unknown> => {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
};
const field = (value: Record<string, unknown>, key: string) => {
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  // Buffers of an owned observation sit behind a getter that copies them. They are sent as they are.
  return descriptor && 'value' in descriptor ? descriptor.value : undefined;
};

/** Null for equal values. Buffers, maps and the like are never equal. */
export function diffContent(before: unknown, after: unknown): ContentPatch | null {
  if (Object.is(before, after)) return null;
  if (Array.isArray(before) && Array.isArray(after)) {
    if (before.length !== after.length) return { value: after };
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
  if (!plain(before) || !Array.isArray(patch.fields)) throw Error('InvalidContentPatch');
  const result: Record<string, unknown> = { ...before };
  for (const key of patch.removed ?? []) delete result[key];
  for (const [key, value] of patch.fields)
    result[key] = applyContentPatch(field(before, key), value);
  return result;
}

/** A whole document. A window of one, or a part that is merged later, stands for itself. */
export const isSharedContent = (content: unknown): content is Record<string, unknown> =>
  plain(content) &&
  Array.isArray(field(content, 'paragraphs')) &&
  !Object.hasOwn(content, 'viewKind') &&
  !content.window;
