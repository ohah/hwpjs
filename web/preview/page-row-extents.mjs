import { documentTextPageFitHeight } from './document-text-page-fit.mjs';
// Placement consumes the full advance. Explicit fit extents cover discardable
// outer spacing and source atomic tables whose complete ink fits the paper.
export function pageRowFitHeight(row) {
  if (!row || !Number.isFinite(row.height) || row.height < 0) return null;
  if (!Object.hasOwn(row, 'pageFitHeight')) return documentTextPageFitHeight(row) ?? row.height;
  return Number.isFinite(row.pageFitHeight) &&
    row.pageFitHeight > 0 &&
    row.pageFitHeight <= row.height &&
    !row.tableVerticalSource
    ? row.pageFitHeight
    : null;
}

// What the row shows, without the space that only keeps the next row away.
export const shownRowHeight = (row) => pageRowFitHeight(row) ?? row.height;

// Kept for caret placement only, including when its y is below the page.
export const isHiddenEmptyLine = (row) =>
  row?.hiddenEmptyLine === true &&
  row.kind === 'text' &&
  row.height === 0 &&
  row.text === '' &&
  row.startUnit === 0 &&
  row.endUnit === 0;

/**
 * A table or an object that no page can hold is not a reason to give up the pages. It starts a page
 * and runs past its text area, and the paper hides the rest.
 */
export const runsPastPage = (row, boxes) =>
  boxes?.paper?.wideTables === true &&
  (row?.tableIndex !== undefined ||
    row?.inlineTables?.length > 0 ||
    (row?.kind === 'text' && row.text?.includes('\ufffc') === true)) &&
  pageRowFitHeight(row) > boxes.page.height;

export function pageRowRequiredHeight(row, keepNextHeight = 0) {
  const fit = pageRowFitHeight(row);
  if (fit === null || !Number.isFinite(keepNextHeight) || keepNextHeight < 0) return null;
  const required = keepNextHeight > 0 ? Math.max(fit, row.height + keepNextHeight) : fit;
  return Number.isFinite(required) ? required : null;
}
