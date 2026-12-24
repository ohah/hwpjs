export function shortChartLabel(value) {
  let result = '',
    length = 0;
  for (const character of value) {
    if (length++ === 128) return result + '…';
    result += character;
  }
  return result;
}
