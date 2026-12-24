// One set of limits for the pages of a print job, the PDF made of them and the browser's print view.
export const MAX_PRINT_PAGES = 500;
export const MAX_PRINT_PAGE_PIXELS = 8_000_000;
export const MAX_PRINT_JOB_PIXELS = 450_000_000;
export const MAX_PRINT_ENCODED_BYTES = 200 * 1024 * 1024;

/** The largest scale up to the requested one at which a long document still fits the job. */
export function fitPrintScale(pages, scale) {
  if (!Array.isArray(pages) || !(scale > 1)) return scale;
  const area = pages.reduce(
    (total, { paper }) => total + (paper?.width ?? 0) * (paper?.height ?? 0),
    0,
  );
  // Rounding a page up to whole pixels adds less than a hundredth.
  const fitting = Math.floor(Math.sqrt((MAX_PRINT_JOB_PIXELS * 0.99) / area) * 100) / 100;
  return fitting >= 1 ? Math.min(scale, fitting) : scale;
}
