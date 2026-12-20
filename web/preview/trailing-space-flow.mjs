// Terminal ASCII spaces keep source/caret advance without creating a line
// containing only overflow whitespace. Other Unicode whitespace is unchanged.
export function trailingSpaceStart(text, offset = 0) {
  let start = text.length;
  while (start > 0 && text[start - 1] === ' ') start--;
  return offset + start;
}

export function hangsTrailingSpace(segment, unit, suffixStart, hasContent) {
  return segment === ' ' && unit >= suffixStart && hasContent;
}

export function inlineCellShadeWidth(row, suffixStart, start, end) {
  // A line-ending space can hang past a full-width picture. Paint only
  // the part inside the line without shortening the caret advance.
  const width = end.x - start.x;
  if (
    start.unit < suffixStart ||
    end.unit !== start.unit + 1 ||
    row.text[start.unit - row.startUnit] !== ' ' ||
    !Number.isFinite(row.width) ||
    row.width <= 0 ||
    !Number.isFinite(width) ||
    width <= 0
  )
    return width;
  return start.x >= row.width ? null : Math.min(end.x, row.width) - start.x;
}
