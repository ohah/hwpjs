import { paginateBodyRows } from './page-row-flow.mjs';
import { sharesOwnLine } from './object-own-line.mjs';
import { picturePageReservations, picturePageLineRegions } from './picture-page-reservations.mjs';

// A top-and-bottom picture on an empty line follows the preceding
// paragraphs. Its old rectangle must not push those paragraphs down while
// the rows above it are still moving. Only the picture crosses the page.
function flowsAfterText(picture, paragraph) {
  const { geometry, position, flow } = picture;
  const [vertical, horizontal, align] = position?.relations ?? [];
  return (
    paragraph?.text === '\ufffc' &&
    vertical === 2 &&
    horizontal === 2 &&
    align === 0 &&
    position.flags?.[1] === true &&
    position.flags[2] === false &&
    position.flags[3] !== true &&
    Number.isSafeInteger(geometry?.verticalOffset) &&
    geometry.verticalOffset >= 0 &&
    geometry.widthRelative === 4 &&
    geometry.heightRelative === 2 &&
    picture.caption == null &&
    Array.isArray(flow.outsideMargins) &&
    flow.outsideMargins.length === 4 &&
    flow.outsideMargins.every((value) => value === 0)
  );
}

// 매 반복은 원본 측정 행에서 시작합니다. 이전 출력 행을 누적 이동하지 않습니다.
export function paginatePictureRows(
  rows,
  setting,
  flows,
  pictures,
  paragraphs,
  { maxIterations = 32, ...options } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    !Number.isSafeInteger(maxIterations) ||
    maxIterations < 1 ||
    maxIterations > 1000 ||
    (options.rowY !== undefined && typeof options.rowY !== 'function') ||
    (options.minimumRowPage !== undefined && typeof options.minimumRowPage !== 'function')
  )
    return unavailable('InvalidPictureFlowBudget');
  if (
    !Array.isArray(pictures) ||
    pictures.some((p) => p.flow?.textWrap !== 1 || p.position?.relations?.[2] !== 0)
  )
    return unavailable('UnsupportedPictureFlowPolicy');
  let page = paginateBodyRows(rows, setting, flows, options);
  if (page.state !== 'paginated' || page.limited) return page;
  const placementOptions = {
    edgePolicy: options.edgePolicy,
    columnScoped: options.columnZones === true,
  };
  let reserved = picturePageReservations(pictures, paragraphs, page.rows, placementOptions);
  if (reserved.state !== 'reserved') return reserved;
  const owners = new Map();
  if (!placementOptions.columnScoped && pictures.length)
    for (const p of paragraphs) owners.set(`${p.section}:${p.paragraph}`, p);
  const follows = pictures.map((picture) =>
    flowsAfterText(picture, owners.get(`${picture.section}:${picture.paragraph}`)),
  );
  function deferOverflow(result) {
    for (const [index, reservation] of result.reservations.entries()) {
      if (!follows[index]) continue;
      const { pageOrdinal, rectangle } = reservation;
      const current = page.pages[pageOrdinal]?.page;
      const next = page.pages[pageOrdinal + 1]?.page;
      if (
        !current ||
        !next ||
        rectangle.y + rectangle.height <= current.y + current.height + 1e-8 ||
        rectangle.height > next.height ||
        current.width !== next.width
      )
        continue;
      const x = rectangle.x + (next.x - current.x);
      if (!Number.isFinite(x)) continue;
      // An offset is relative to the original paragraph. The deferred
      // picture starts at the next body top without repeating that gap.
      const target = { ...rectangle, x, y: next.y };
      if (
        result.reservations.some(
          (other) =>
            other.pageOrdinal === pageOrdinal + 1 &&
            other.rectangle.y < target.y + target.height &&
            target.y < other.rectangle.y + other.rectangle.height,
        )
      )
        continue;
      result.reservations[index] = {
        ...reservation,
        rectangle: target,
        pageOrdinal: pageOrdinal + 1,
        deferredFromPreviousPage: true,
      };
    }
  }
  deferOverflow(reserved);
  const signature = (value) =>
    JSON.stringify(
      value.reservations.map((item) => [
        item.section,
        item.pictureNode,
        item.pageOrdinal,
        item.rectangle,
        item.columnBox,
        item.deferredFromPreviousPage,
      ]),
    );
  let previousReservations;
  const anchorPages = new Map();
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    // 쪽을 옮긴 그림도 있으므로 현재 반복의 예약만 쪽별로 모읍니다.
    const byPage = new Map();
    for (let index = 0; index < pictures.length; index++) {
      const picture = pictures[index],
        reservation = reserved.reservations[index];
      const pageOrdinal = reservation.pageOrdinal;
      if (!byPage.has(pageOrdinal)) byPage.set(pageOrdinal, []);
      byPage.get(pageOrdinal).push(index);
      const key = `${picture.section}:${picture.paragraph}`;
      anchorPages.set(
        key,
        Math.max(
          anchorPages.get(key) ?? 0,
          reservation.pageOrdinal - (reservation.deferredFromPreviousPage ? 1 : 0),
        ),
      );
    }
    let failure;
    // 그림이 밀어낸 호스트를 이전 페이지로 되돌려 예약을 진동시키지 않습니다.
    page = paginateBodyRows(rows, setting, flows, {
      ...options,
      minimumRowPage(row) {
        const supplied = options.minimumRowPage?.(row) ?? 0;
        if (!Number.isSafeInteger(supplied) || supplied < 0) return NaN;
        return Math.max(supplied, anchorPages.get(`${row.section}:${row.paragraph}`) ?? 0);
      },
      rowY(row, context) {
        const clear = (y) => options.rowY?.(row, { ...context, y }) ?? y;
        let y = clear(context.y);
        // A line of nothing but anchors has no height, so no picture stands in its way.
        if (!Number.isFinite(y) || row.height === 0) return y;
        const local = byPage.get(context.pageOrdinal);
        if (!local) return y;
        const around = [];
        for (const index of local) {
          const item = reserved.reservations[index];
          if (sharesOwnLine(row, item)) continue;
          if (
            follows[index] &&
            item.section === row.section &&
            row.paragraph < pictures[index].paragraph
          )
            continue;
          around.push(item);
        }
        for (let attempt = 0; attempt <= around.length; attempt++) {
          const region = picturePageLineRegions(
            { x: context.column.x, y, width: context.column.width, height: row.height },
            context.pageOrdinal,
            around,
          );
          if (region.state !== 'available') {
            failure = region.state;
            return NaN;
          }
          if (region.regions.length) return y;
          if (!Number.isFinite(region.nextY) || region.nextY <= y) {
            failure = 'InvalidPictureFlowAdvance';
            return NaN;
          }
          y = clear(region.nextY);
          if (!Number.isFinite(y)) return y;
        }
        failure = 'PictureFlowAdvanceLimit';
        return NaN;
      },
    });
    if (failure) return unavailable(failure);
    if (page.state !== 'paginated' || page.limited) return page;
    const next = picturePageReservations(pictures, paragraphs, page.rows, placementOptions);
    if (next.state !== 'reserved') return next;
    deferOverflow(next);
    if (signature(next) === signature(reserved))
      return {
        ...page,
        pictureReservations: next.reservations,
        pictureFlowIterations: iteration + 1,
      };
    previousReservations = reserved.reservations;
    reserved = next;
  }
  return {
    ...unavailable('PictureFlowConvergenceLimit'),
    pictureFlowIterations: maxIterations,
    previousPictureReservations: previousReservations,
    pictureReservations: reserved.reservations,
  };
}
