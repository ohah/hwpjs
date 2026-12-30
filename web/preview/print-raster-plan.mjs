import { printHeaderTableOverhangs } from './print-header-table-overhang.mjs';
import { MAX_PRINT_JOB_PIXELS, MAX_PRINT_PAGE_PIXELS, MAX_PRINT_PAGES } from './print-limits.mjs';

const MAX_EDGE = 8192;

/** The paper of every page in order, with the size of its picture. */
export function printRasterPages(layout, scale, singleSection) {
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < 1 || scale > 3)
    throw Error('InvalidPrintScale');
  if (layout.pages.length > MAX_PRINT_PAGES)
    throw Object.assign(Error('PrintPageCountBudgetExceeded'), { pageCount: layout.pages.length });
  let bottom = 0;
  let totalPixels = 0;
  let maxPagePixels = 0;
  const pages = layout.pages.map(
    ({ paper, section = singleSection, ordinal: sourceOrdinal }, ordinal) => {
      const { x, y, width, height } = paper ?? {};
      if (
        ![x, y, width, height, x + width, y + height].every(Number.isFinite) ||
        (sourceOrdinal !== undefined && sourceOrdinal !== ordinal) ||
        !Number.isSafeInteger(section) ||
        section < 0 ||
        x < 0 ||
        y + 1e-8 < bottom ||
        width <= 0 ||
        height <= 0
      )
        throw Error('InvalidPrintPageOrderOrGeometry');
      bottom = y + height;
      const pixelWidth = Math.ceil(width * scale);
      const pixelHeight = Math.ceil(height * scale);
      const pixels = pixelWidth * pixelHeight;
      totalPixels += pixels;
      maxPagePixels = Math.max(maxPagePixels, pixels);
      if (
        pixelWidth > MAX_EDGE ||
        pixelHeight > MAX_EDGE ||
        pixels > MAX_PRINT_PAGE_PIXELS ||
        totalPixels > MAX_PRINT_JOB_PIXELS
      )
        throw Error('PrintRasterBudgetExceeded');
      return { ordinal, section, x, y, width, height, pixelWidth, pixelHeight };
    },
  );
  return { pages, totalPixels, maxPagePixels };
}

export function planPrintRaster(layout, scale = 1, singleSection, content) {
  if (layout.pageNumberSourceUnavailable) throw Error('HwpxPageNumberDisplaySourceAbiUnavailable');
  // A failed layout has no pages on which to place numbers. Preserve
  // the cause, while keeping independent page-number errors authoritative.
  if (layout.pageNumberError === 'IncompleteHwpxPageNumberScene' && layout.pageLayoutError)
    throw Error(`IncompletePrintLayout:${layout.pageLayoutError}`);
  if (layout.pageNumberError) throw Error(`IncompletePrintPageNumbers:${layout.pageNumberError}`);
  if (layout.pageAreaInheritanceError)
    throw Error(`IncompletePrintLayout:${layout.pageAreaInheritanceError}`);
  if (typeof scale !== 'number' || !Number.isFinite(scale) || scale < 1 || scale > 3)
    throw Error('InvalidPrintScale');
  const headerTableOverhangs = layout.pageAreaOverflow?.length
    ? printHeaderTableOverhangs(layout, content)
    : null;
  if (
    layout.state !== 'paginated' ||
    layout.limited ||
    layout.pageLayoutError ||
    layout.sourceCoverage === 'incomplete' ||
    layout.objectPlaceholders?.length ||
    layout.documentPageNumbersExact === false ||
    (layout.pageAreaOverflow?.length && !headerTableOverhangs) ||
    layout.unverifiedTableSources?.length ||
    layout.unverifiedDrawingSources?.length ||
    layout.unverifiedSectionSources?.length ||
    !layout.pages?.length
  )
    throw Error(
      `IncompletePrintLayout:${layout.pageLayoutError ?? layout.pageLayoutMode ?? 'Unknown'}`,
    );
  // The screen shows a chart that is too large for its page or its cell.
  const tooLarge = layout.chartWrapReservations?.find((row) => row.overflow);
  if (tooLarge) throw Error(`IncompletePrintLayout:${tooLarge.overflow}`);
  return {
    ...printRasterPages(layout, scale, singleSection),
    ...(headerTableOverhangs ? { headerTableOverhangs } : {}),
  };
}
