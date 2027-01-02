import { columnAnchorLines, columnOwner, columnPictureBreaks } from './column-anchor-lines.mjs';
import { paginateBodyRows } from './page-row-flow.mjs';
import { bodyRowSources } from './body-row-sources.mjs';
import {
  canCombinePictureReservations,
  createReservedBodyCallbacks,
} from './reserved-body-callbacks.mjs';
import { picturePageReservations } from './picture-page-reservations.mjs';
import { pictureCaptionPageFit } from './picture-caption-page-fit.mjs';

/** Whether the text of a picture stands at the top of the page that was chosen for it. */
function beginsPage(page, { section, paragraph }, ordinal) {
  const index = page.rows.findIndex(
    (row) => row.kind === 'text' && row.section === section && row.paragraph === paragraph,
  );
  return (
    index > 0 &&
    page.rows[index].pageOrdinal === ordinal &&
    page.rows[index - 1].pageOrdinal === ordinal - 1
  );
}

// 매 반복은 원문 carrier에서 시작합니다. 표 행의 형태나 수평 위치는 바꾸지 않습니다.
export function paginateReservedPictureRows(
  rows,
  setting,
  flows,
  pictures,
  paragraphs,
  measure,
  {
    maxIterations = 32,
    captionParagraphs = paragraphs,
    captionMeasure = measure,
    reservedBody,
    ...options
  } = {},
) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    typeof measure !== 'function' ||
    !Number.isSafeInteger(maxIterations) ||
    maxIterations < 1 ||
    maxIterations > 1000 ||
    (reservedBody
      ? !canCombinePictureReservations(options.columnZones, reservedBody.reservations) ||
        typeof options.measurePositionedRow !== 'function' ||
        reservedBody.callbacks?.measurePositionedRow !== options.measurePositionedRow ||
        reservedBody.callbacks.rowY !== options.rowY
      : options.measurePositionedRow !== undefined) ||
    (options.rowY !== undefined && typeof options.rowY !== 'function') ||
    (options.minimumRowPage !== undefined && typeof options.minimumRowPage !== 'function')
  )
    return fail('InvalidReservedPictureFlow');
  if (
    !Array.isArray(pictures) ||
    pictures.some((p) => ![0, 1].includes(p?.flow?.textWrap) || p.position?.relations?.[2] !== 0)
  )
    return fail('UnsupportedReservedPicturePolicy');
  const lines =
    options.columnZones && Array.isArray(paragraphs)
      ? columnAnchorLines(paragraphs, pictures)
      : new Map();
  let sources = bodyRowSources(rows, paragraphs, {
    maxRows: options.maxRows,
  });
  if (sources.state !== 'prepared') return sources;
  let page = paginateBodyRows(rows, setting, flows, options);
  if (page.state !== 'paginated' || page.limited) return page;
  const placement = {
    columnScoped: options.columnZones === true,
    columnAnchorLines: lines,
    edgePolicy: options.edgePolicy,
    captionMeasure,
    captionParagraphs,
    maxCaptionRows: options.maxRows ?? 20000,
  };
  let reserved = picturePageReservations(pictures, paragraphs, page.rows, placement);
  if (reserved.state !== 'reserved') return reserved;
  if (lines.size) {
    const breaks = columnPictureBreaks(lines, page.rows, pictures, reserved.reservations);
    sources = bodyRowSources(sources.rows, paragraphs, {
      splitUnit: (row) => breaks.get(columnOwner(row)),
      maxRows: options.maxRows,
    });
    if (sources.state !== 'prepared') return sources;
  }
  const signature = (value) =>
    JSON.stringify(
      value.reservations.map((r) => [
        r.section,
        r.pictureNode,
        r.pageOrdinal,
        r.rectangle,
        r.flowRectangle,
        r.columnBox,
      ]),
    );
  const anchorPages = new Map(),
    told = new Map(),
    released = new Set(),
    free = new WeakMap();
  // What the last pages left free, by the text of each picture in turn.
  let applied = [];
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let before = '';
    for (let i = 0; i < pictures.length; i++) {
      const key = `${pictures[i].section}:${pictures[i].paragraph}`;
      const reservation = reserved.reservations[i];
      const basis = before;
      before += applied[i] ?? '';
      // The page was chosen before the pictures above had their room. The text may end higher now.
      if (
        !released.has(key) &&
        told.has(key) &&
        told.get(key) !== basis &&
        beginsPage(page, pictures[i], anchorPages.get(key))
      ) {
        released.add(key);
        anchorPages.delete(key);
        told.set(key, basis);
        continue;
      }
      if (!told.has(key)) told.set(key, basis);
      const fit = pictureCaptionPageFit(
        reservation,
        page.pages.find((p) => p.ordinal === reservation.pageOrdinal),
      );
      if (fit.state === 'unavailable') return fit;
      anchorPages.set(
        key,
        Math.max(
          anchorPages.get(key) ?? 0,
          reservation.pageOrdinal + (fit.state === 'advance' ? 1 : 0),
        ),
      );
    }
    applied = reserved.reservations.map((item) =>
      JSON.stringify([item.pageOrdinal, item.rectangle, item.flowRectangle]),
    );
    const regions = reservedBody
      ? [...reservedBody.reservations, ...reserved.reservations]
      : reserved.reservations;
    const callbacks = createReservedBodyCallbacks(regions, measure, {
      rowY: reservedBody ? reservedBody.rowY : options.rowY,
      maxIterations,
      free,
    });
    if (callbacks.state !== 'ready') return callbacks;
    page = paginateBodyRows(sources.rows, setting, flows, {
      ...options,
      minimumRowPage(row) {
        return Math.max(
          options.minimumRowPage?.(row) ?? 0,
          anchorPages.get(`${row.section}:${row.paragraph}`) ?? 0,
        );
      },
      rowY: callbacks.rowY,
      measurePositionedRow: callbacks.measurePositionedRow,
    });
    if (callbacks.failure()) return { ...fail(callbacks.failure()), ...callbacks.diagnostic() };
    if (page.state !== 'paginated' || page.limited) return page;
    const next = picturePageReservations(pictures, paragraphs, page.rows, placement);
    if (next.state !== 'reserved') return next;
    if (signature(next) === signature(reserved)) {
      if (page.rows.length + (next.captionRows?.length ?? 0) > (options.maxRows ?? 20000))
        return fail('PictureCaptionRowLimit');
      return {
        ...page,
        pictureReservations: next.reservations,
        pictureCaptionRows: next.captionRows ?? [],
        pictureFlowIterations: iteration + 1,
      };
    }
    reserved = next;
  }
  return { ...fail('ReservedPictureConvergenceLimit'), pictureFlowIterations: maxIterations };
}
