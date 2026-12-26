/**
 * Paints objects from the lowest to the highest. Objects with one value keep the order in which they
 * came. An object without a value leaves the order of all of them as it came.
 */
export function createObjectPaintQueue() {
  const objects = [];
  return {
    add(order, paint) {
      objects.push({ order, paint });
    },
    paint() {
      if (objects.every(({ order }) => Number.isInteger(order)))
        objects.sort((a, b) => a.order - b.order);
      for (const { paint } of objects) paint();
    },
  };
}
