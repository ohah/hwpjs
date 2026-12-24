/** Below, at or above zero as the first dotted version is older, the same or newer. */
export function compareVersions(first, second) {
  const parts = (value) =>
    String(value ?? '')
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0);
  const [a, b] = [parts(first), parts(second)];
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);
    if (difference) return difference;
  }
  return 0;
}
