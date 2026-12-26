let current = null;
const fallback = new WeakMap();
const functionSource = Function.prototype.toString;
const natives = new WeakSet();
const nativeFunction = (value) => {
  if (typeof value !== 'function') return false;
  if (natives.has(value)) return true;
  const native = /\{\s*\[native code\]\s*\}/.test(functionSource.call(value));
  if (native) natives.add(value);
  return native;
};
// identity 조회는 알 수 없는 전역 accessor를 실행하지 않습니다.
function dataConstructor() {
  try {
    const intl = Object.getOwnPropertyDescriptor(globalThis, 'Intl');
    if (!intl || !Object.hasOwn(intl, 'value')) return null;
    const constructor = Object.getOwnPropertyDescriptor(intl.value, 'Segmenter');
    return constructor && Object.hasOwn(constructor, 'value') ? constructor.value : null;
  } catch {
    return null;
  }
}
function currentInstance(value, prototype) {
  return (
    Object.getPrototypeOf(value) === prototype &&
    !Object.getOwnPropertyDescriptor(value, 'segment') &&
    !Object.getOwnPropertyDescriptor(value, 'resolvedOptions')
  );
}
// cache 적격성만 확인합니다. 알 수 없는 구현의 분절 사용 자체를 거부하지 않습니다.
function webEntry(C, kind) {
  try {
    if (!nativeFunction(C)) return null;
    const prototype = Object.getOwnPropertyDescriptor(C, 'prototype')?.value;
    const segment = Object.getOwnPropertyDescriptor(prototype, 'segment')?.value;
    const resolve = Object.getOwnPropertyDescriptor(prototype, 'resolvedOptions')?.value;
    if (!nativeFunction(segment) || !nativeFunction(resolve)) return null;
    let record = fallback.get(C);
    if (
      !record ||
      record.prototype !== prototype ||
      record.segment !== segment ||
      record.resolve !== resolve
    ) {
      record = { prototype, segment, resolve, kinds: new Map() };
      fallback.set(C, record);
    }
    const cached = record.kinds.get(kind);
    if (cached && !currentInstance(cached.value, prototype)) record.kinds.delete(kind);
    if (!record.kinds.has(kind)) {
      const value = new C('ko', { granularity: kind });
      if (!currentInstance(value, prototype)) return null;
      const options = resolve.call(value);
      if (options.locale !== 'ko' || options.granularity !== kind) return null;
      const empty = segment.call(value, '');
      if (!empty || typeof empty[Symbol.iterator] !== 'function') return null;
      record.kinds.set(kind, { value, identity: Object.freeze({}) });
    }
    return record.kinds.get(kind);
  } catch {
    return null;
  }
}
export function withTextBoundaries(provider, callback) {
  if (!provider) throw Error('TextBoundaryProviderMissing');
  const old = current;
  current = provider;
  try {
    const v = callback();
    if (v && typeof v.then === 'function') throw Error('AsyncTextBoundaryScope');
    return v;
  } finally {
    current = old;
  }
}
// null은 증분 cache 비적격입니다. 현재 Native 포트에는 의미 epoch 계약이 없습니다.
export function currentTextBoundaryIdentity() {
  if (current) return null;
  return webEntry(dataConstructor(), 'grapheme')?.identity ?? null;
}
export function createTextSegmenter(kind) {
  const provider = current;
  if (provider)
    return {
      segment(text) {
        if (kind === 'word') return provider.word();
        const rows = provider.segments(text);
        return {
          [Symbol.iterator]: () => rows[Symbol.iterator](),
          containing(unit) {
            return rows.find((r) => r.index <= unit && unit < r.index + r.segment.length);
          },
        };
      },
    };
  const C = globalThis.Intl?.Segmenter;
  if (typeof C !== 'function') throw Error('IntlSegmenterUnavailable');
  return (
    (dataConstructor() === C ? webEntry(C, kind)?.value : null) ??
    new C('ko', { granularity: kind })
  );
}

// Letters that never join another one of these into one cluster. Marks, joiners, jamo, carriage
// returns and everything outside the basic plane are not among them.
const LETTERS =
  /^[\t\n\x20-\x7e\xa0-\xac\xae-\xff\u2000-\u200a\u2010-\u2027\u2030-\u205e\u2070-\u20bf\u2100-\u27bf\u3000-\u3029\u3030-\u303f\u3041-\u3096\u30a0-\u30ff\u3131-\u318e\u3200-\u33ff\u4e00-\u9fff\uac00-\ud7a3\ue000-\uf8ff\uff01-\uff60\ufffc]*$/;
let lastText = '',
  lastPlain = true;
const plain = (text) => {
  if (text !== lastText) {
    lastPlain = LETTERS.test(text);
    lastText = text;
  }
  return lastPlain;
};
/** Whether each unit of the text is a letter of its own, as the segmenter of the browser says. */
export const hasPlainLetters = (text) =>
  typeof text === 'string' && !current && webEntry(dataConstructor(), 'grapheme') !== null
    ? plain(text)
    : false;

/** The segments of a text of plain letters, without cutting it. */
function letters(text) {
  const at = (index) => ({ segment: text[index], index, input: text });
  const from = (start) => ({
    [Symbol.iterator]() {
      let index = start;
      return {
        next: () =>
          index < text.length
            ? { value: at(index++), done: false }
            : { value: undefined, done: true },
      };
    },
  });
  return {
    ...from(0),
    from,
    /** Each unit is one segment, so the text serves as their list. */
    texts: text,
    containing: (unit) => (unit >= 0 && unit < text.length ? at(Math.trunc(unit)) : undefined),
  };
}
export const createNativeGraphemeSegmenter = () => createTextSegmenter('grapheme');
/** The browser cuts a whole paragraph for each of its lines. Most have nothing to cut. */
export function createLetterSegmenter() {
  const segmenter = createTextSegmenter('grapheme');
  if (current || webEntry(dataConstructor(), 'grapheme')?.value !== segmenter) return segmenter;
  return {
    segment: (text) =>
      typeof text === 'string' && plain(text) ? letters(text) : segmenter.segment(text),
  };
}
/** The texts of all segments, in an array or in a string of single letters. */
export const segmentTexts = (segments) =>
  segments.texts ?? [...segments].map(({ segment }) => segment);
export const createNativeWordSegmenter = () => createTextSegmenter('word');
