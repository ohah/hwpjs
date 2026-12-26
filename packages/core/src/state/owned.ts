const SECRETS = /^(password|plaintext|decryptedBytes)$/i,
  SECRET_LENGTHS = new Set([8, 9, 14]);

/** Copies at public boundaries. No WASM view or caller-owned backing store escapes. */
export function copyOwned<T>(value: T, observation = false, seen = new Set<object>()): T {
  // 내부 생성·동결 관측만 재사용합니다. 외부 accessor 입력은 이 권위를 얻지 못합니다.
  if (
    observation &&
    value !== null &&
    typeof value === 'object' &&
    immutableObservations.has(value)
  )
    return value;

  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    typeof value === 'undefined'
  )
    return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('InvalidNumber');
    return value;
  }
  if (typeof value !== 'object') throw new TypeError('UnsupportedPayload');
  if (
    typeof SharedArrayBuffer !== 'undefined' &&
    (value instanceof SharedArrayBuffer ||
      (ArrayBuffer.isView(value) && value.buffer instanceof SharedArrayBuffer))
  )
    throw new TypeError('SharedBufferUnsupported');
  if (value instanceof Uint8Array)
    return new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice() as T;
  if (value instanceof ArrayBuffer) return value.slice(0) as T;
  if (seen.has(value)) throw new TypeError('CyclicPayload');
  seen.add(value);
  try {
    if (observation && value instanceof Map)
      return new Map(
        [...value].map(([k, v]) => [copyOwned(k, true, seen), copyOwned(v, true, seen)]),
      ) as T;
    if (observation && value instanceof Set)
      return new Set([...value].map((v) => copyOwned(v, true, seen))) as T;
    if (Array.isArray(value)) return value.map((v) => copyOwned(v, observation, seen)) as T;
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new TypeError('UnsupportedPayload');
    const result: Record<string, unknown> = Object.create(null);
    for (const key of Reflect.ownKeys(value)) {
      if (typeof key !== 'string') throw new TypeError('UnsupportedPayload');
      const descriptor = Object.getOwnPropertyDescriptor(value, key)!;
      if (!('value' in descriptor)) throw new TypeError('AccessorPayloadUnsupported');
      if (observation && SECRET_LENGTHS.has(key.length) && SECRETS.test(key)) continue;
      result[key] = copyOwned(descriptor.value, observation, seen);
    }
    return result as T;
  } finally {
    seen.delete(value);
  }
}
export function freezeDTO<T>(value: T): T {
  if (
    value &&
    typeof value === 'object' &&
    !(value instanceof ArrayBuffer) &&
    !ArrayBuffer.isView(value) &&
    !(value instanceof Map) &&
    !(value instanceof Set)
  ) {
    if (immutableObservations.has(value)) {
      return value;
    }
    for (const child of Object.values(value)) freezeDTO(child);
    Object.freeze(value);
  }
  return value;
}
export function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    !!value &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}
/** Consume rejections from prohibited async callbacks without awaiting them. */
export function discardPromise(value: unknown): void {
  if (isPromiseLike(value)) void Promise.resolve(value).catch(() => {});
}

class Given {
  constructor(object: object) {
    // oxlint-disable-next-line no-constructor-return -- the mark below goes on the object itself
    return object;
  }
}
/**
 * Marks the objects that were made here. Only this class can set or see the mark, and copies of an
 * object do not have it. A document has a million of them, which a weak set would keep moving about.
 */
class OwnedMark extends Given {
  // oxlint-disable-next-line no-unused-private-class-members
  readonly #owned = true;
  static set(object: object) {
    new OwnedMark(object);
  }
  static has(object: object): boolean {
    return #owned in object;
  }
}
const immutableObservations = { has: OwnedMark.has };
/** The ones of them with a leaf that is copied each time it is read. */
const copiedLeaves = new WeakSet<object>();
/** Internal membership query only. Does not brand, copy, or freeze caller input. */
export function isOwnedImmutableObservation(value: unknown): value is object {
  return value !== null && typeof value === 'object' && immutableObservations.has(value);
}

const setPrototypeOf = Object.setPrototypeOf;
/**
 * An object without a prototype like those of `Object.create(null)`, but with the layout that all
 * objects with its keys share. A document has a hundred thousand rows of a few kinds: they take a
 * sixth of the memory this way and are copied several times faster.
 */
const publish = (node: object): object => {
  if (!Array.isArray(node)) setPrototypeOf(node, null);
  OwnedMark.set(node);
  return Object.freeze(node);
};
const mutable = (item: unknown) =>
  item instanceof ArrayBuffer ||
  ArrayBuffer.isView(item) ||
  item instanceof Map ||
  item instanceof Set;

/** Copies and freezes in one go. What it refuses is what `copyOwned` refuses. */
function ownPart(item: unknown, seen: Set<object>): unknown {
  if (item === null || typeof item !== 'object') return copyOwned(item, true);
  if (immutableObservations.has(item)) return item;
  if (seen.has(item)) throw new TypeError('CyclicPayload');
  seen.add(item);
  try {
    // The owned backing store exists only in this closure; consumers get copies.
    const leaf = (node: object, key: string | number, child: unknown) => {
      const owned = copyOwned(child, true, seen);
      Object.defineProperty(node, key, {
        enumerable: true,
        get: () => freezeDTO(copyOwned(owned, true)),
      });
      copiedLeaves.add(node);
    };
    if (Array.isArray(item)) {
      const leaves: [number, unknown][] = [];
      const node = item.map((child, index) => {
        if (mutable(child)) return void leaves.push([index, child]);
        return ownPart(child, seen);
      });
      for (const [index, child] of leaves) leaf(node, index, child);
      return publish(node);
    }
    const prototype = Object.getPrototypeOf(item);
    if (prototype !== Object.prototype && prototype !== null)
      throw new TypeError('UnsupportedPayload');
    const node: Record<string, unknown> = {};
    for (const key of Reflect.ownKeys(item)) {
      if (typeof key !== 'string') throw new TypeError('UnsupportedPayload');
      const descriptor = Object.getOwnPropertyDescriptor(item, key)!;
      if (!('value' in descriptor)) throw new TypeError('AccessorPayloadUnsupported');
      if (SECRET_LENGTHS.has(key.length) && SECRETS.test(key)) continue;
      const child = descriptor.value;
      if (mutable(child)) leaf(node, key, child);
      else if (key === '__proto__')
        Object.defineProperty(node, key, {
          enumerable: true,
          configurable: true,
          value: ownPart(child, seen),
        });
      else node[key] = ownPart(child, seen);
    }
    return publish(node);
  } finally {
    seen.delete(item);
  }
}

/** Stable plain DTOs with copy-on-access leaves for mutable built-in containers. */
export function ownObservation<T>(value: T): () => T {
  if (value && typeof value === 'object' && immutableObservations.has(value)) return () => value;
  if (mutable(value)) {
    const owned = copyOwned(value, true);
    return () => freezeDTO(copyOwned(owned, true));
  }
  const stable = ownPart(value, new Set()) as T;
  return () => stable;
}

/** An observation whose parts can be read straight: none of them is copied each time. */
export const isPlainObservation = (value: object): boolean =>
  immutableObservations.has(value) && !copiedLeaves.has(value);

/**
 * The same observation with some of its numbers or texts moved on. All its other parts are the very
 * same ones. Null when the item is no observation, or has a leaf that is copied each time it is read.
 */
export function renumberedObservation(
  item: object,
  keys: readonly string[],
  move: (value: unknown) => number | string,
): object | null {
  if (!isPlainObservation(item) || Array.isArray(item)) return null;
  const node: Record<string, unknown> = { ...item };
  for (const key of keys) {
    const value = move(node[key]);
    if (typeof value === 'number' ? !Number.isFinite(value) : typeof value !== 'string')
      throw new TypeError('InvalidNumber');
    node[key] = value;
  }
  return publish(node);
}
