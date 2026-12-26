/**
 * Paints objects from the lowest to the highest. Objects with one value keep the order in which they
 * came, after the table that holds them. An object without a value leaves the order of all of them as
 * it came.
 */
export function createObjectPaintQueue() {
  const objects = [];
  return {
    add(order, paint, inTable = false) {
      objects.push({ order, paint, inTable });
    },
    paint() {
      if (objects.every(({ order }) => Number.isInteger(order)))
        objects.sort((a, b) => a.order - b.order || a.inTable - b.inTable);
      for (const { paint } of objects) paint();
    },
  };
}
