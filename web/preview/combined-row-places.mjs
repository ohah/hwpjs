const MOST_TURNS = 16;

/**
 * Two ways of moving a row out of the way of objects, as one. Each of them may move it to where the
 * other has an object, so they take turns until both leave it there.
 */
export function combinedRowY(first, second) {
  if (!first || !second) return first ?? second;
  return (row, context) => {
    let { y } = context;
    for (let turn = 0; turn < MOST_TURNS; turn++) {
      const next = second(row, { ...context, y: first(row, { ...context, y }) });
      if (next === y || !Number.isFinite(next)) return next;
      y = next;
    }
    return NaN;
  };
}

/** The later of the two pages that a row may not stand before. */
export function combinedRowPage(first, second) {
  if (!first || !second) return first ?? second;
  return (row) => Math.max(first(row) ?? 0, second(row) ?? 0);
}
