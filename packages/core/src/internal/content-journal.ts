import { invertContentPatch, type ContentPatch } from './content-sharing.ts';

/** More steps than this are read from the document instead. */
const MOST_STEPS = 64;
/** The number of items a step holds in itself, and all steps together. What a patch only counts on
 * costs nothing. */
const MOST_ITEMS = 100_000;
const MOST_TOGETHER = 400_000;

/** Parts that a patch brings along; it stops counting where there are too many. */
function weight(value: unknown, left: number): number {
  if (value === null || typeof value !== 'object') return 0;
  let sum = 1;
  for (const child of Object.values(value)) {
    if (sum > left) return sum;
    sum += weight(child, left - sum);
  }
  return sum;
}

/**
 * How the contents of an edit history follow from each other. A revision of the history always
 * shows the same document, so undo and redo take back or repeat what the edit before changed in the
 * content, and nobody reads the document again.
 */
export function createContentJournal() {
  // The steps that lead away from a revision, by the revision they lead to.
  const steps = new Map<number, Map<number, ContentPatch>>();
  const order: [number, number, number][] = [];
  let together = 0;
  const clear = () => {
    steps.clear();
    order.length = together = 0;
  };
  const add = (from: number, to: number, patch: ContentPatch) => {
    if (!steps.has(from)) steps.set(from, new Map());
    steps.get(from)!.set(to, patch);
  };
  return {
    clear,
    /** An edit led from one content to the next. */
    record(from: number, to: number, before: unknown, after: unknown, patch: ContentPatch) {
      if (from === to) {
        // The same revision shows something else now, so what is known of it is out of date.
        clear();
        return;
      }
      if (steps.get(from)?.has(to)) return;
      const back = invertContentPatch(before, after, patch);
      const held = weight(back, MOST_ITEMS) + weight(patch, MOST_ITEMS);
      if (held > MOST_ITEMS) return;
      add(from, to, patch);
      add(to, from, back);
      order.push([from, to, held]);
      together += held;
      while (order.length > MOST_STEPS || together > MOST_TOGETHER) {
        const [one, other, gone] = order.shift()!;
        together -= gone;
        steps.get(one)?.delete(other);
        steps.get(other)?.delete(one);
      }
    },
    /** The steps between two revisions, or null when some of them are not known. */
    path(from: number, to: number): readonly ContentPatch[] | null {
      const reached = new Map<number, { from: number; patch: ContentPatch } | null>([[from, null]]);
      let edge = [from];
      while (edge.length && !reached.has(to)) {
        const next: number[] = [];
        for (const revision of edge)
          for (const [other, patch] of steps.get(revision) ?? [])
            if (!reached.has(other)) {
              reached.set(other, { from: revision, patch });
              next.push(other);
            }
        edge = next;
      }
      if (from === to || !reached.has(to)) return null;
      const path: ContentPatch[] = [];
      for (let at = reached.get(to); at; at = reached.get(at.from)) path.unshift(at.patch);
      return path;
    },
  };
}
