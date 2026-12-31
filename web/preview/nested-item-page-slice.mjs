import { rowTextHeight, rowTextTop } from './row-geometry.mjs';

/**
 * The part of a nested box or line that one page shows when no page can hold the whole. A line
 * appears once: with its text when it has any, otherwise where the table on it begins.
 * Coordinates are in the space of the cut. Returns null when this page shows nothing of it.
 */
export function nestedItemPageSlice(item, top, start, end) {
  const bottom = top + item.height,
    y =
      top < start && item.afterHeader
        ? Math.max(top + item.afterHeader, start)
        : Math.max(top, start),
    height = Math.min(bottom, end) - y;
  if (height <= 0) return null;
  if (!Object.hasOwn(item, 'kind'))
    return {
      y,
      height,
      continuesBefore: top < start || item.continuesBefore === true,
      continuesAfter: bottom > end || item.continuesAfter === true,
    };
  const visible = /[^\s\ufffc]/u.test(item.text ?? ''),
    textHeight = Math.min(rowTextHeight(item), height),
    textTop = top + rowTextTop(item);
  const shown = visible ? Math.min(textTop, bottom - textHeight) : top;
  if (shown < start || shown >= end) return null;
  return {
    y,
    height,
    textHeight,
    textTop: visible ? Math.min(shown, end - textHeight) - y : 0,
    ...(item.lineItems ? { lineItems: undefined } : {}),
  };
}
