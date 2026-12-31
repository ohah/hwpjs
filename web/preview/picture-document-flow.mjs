import { paginatePictureDocument } from './picture-document-pages.mjs';
import { picturePageReservations } from './picture-page-reservations.mjs';
import { pictureLineRegions } from './picture-line-regions.mjs';

// 종이 왼쪽 위에서 정한 그림은 표식 줄이 앞쪽으로 돌아가도 좌표가 변하지 않습니다.
function canSeparateAnchor(picture, paragraphs) {
  const { position, flow } = picture;
  return (
    picture.anchorUnit === 0 &&
    picture.caption == null &&
    picture.geometry.treatAsCharacter === false &&
    flow.textWrap === 0 &&
    [0, 1, 2, 3].includes(flow.textFlow) &&
    picture.geometry.widthRelative === 4 &&
    picture.geometry.heightRelative === 2 &&
    position.relations.every((value) => value === 0) &&
    paragraphs.some(
      (p) => p.section === picture.section && p.paragraph === picture.paragraph && !p.tableCell,
    )
  );
}

// 글을 놓을 수 있는 쪽이 막혀 있으면 앞 문장과 표식이 통째로 그림 아래로 밀립니다.
// 이 이동을 그림의 원래 쪽을 다시 결정하는 근거로 사용하지 않습니다.
function blocksBodyLine(prior, page) {
  if (!prior || prior.deferredFromPreviousPage) return false;
  const body = page.pages.find((p) => p.ordinal === prior.pageOrdinal)?.page;
  if (!body) return false;
  const space = pictureLineRegions(body, prior.rectangle, prior.flow);
  return space.state === 'available' && space.regions.length === 0;
}

// 한컴 인쇄에서 표식 줄이 본문 높이의 3/4에 도달하면 그림만 다음 종이에 놓입니다.
function paperReservation(picture, current, page, prior) {
  const { pageOrdinal, rectangle } = current;
  if (blocksBodyLine(prior, page)) {
    if (prior.pageOrdinal === pageOrdinal) return current;
    if (prior.pageOrdinal + 1 === pageOrdinal) return { ...prior, anchorPageOrdinal: pageOrdinal };
  }
  const source = page.pages.find((p) => p.ordinal === pageOrdinal);
  const next = page.pages.find((p) => p.ordinal === pageOrdinal + 1)?.paper;
  if (!source || !next) return current;
  const host = page.rows.find(
    (r) =>
      r.kind === 'text' &&
      r.section === picture.section &&
      r.paragraph === picture.paragraph &&
      r.startUnit === 0,
  );
  if (!host || host.y - source.page.y + 1e-8 < source.page.height * 0.75) return current;
  const x = next.x + (rectangle.x - source.paper.x);
  const y = next.y + (rectangle.y - source.paper.y);
  if (![x, y, x + rectangle.width, y + rectangle.height].every(Number.isFinite)) return current;
  return {
    ...current,
    pageOrdinal: pageOrdinal + 1,
    rectangle: { ...rectangle, x, y },
    deferredFromPreviousPage: true,
  };
}

// 매번 원문 문단에서 다시 측정해 이전 결과의 이동이 누적되지 않게 합니다.
export function paginatePictureDocumentFlow(
  paragraphs,
  setting,
  pictures,
  measure,
  flows,
  {
    maxIterations = 32,
    edgePolicy,
    captionMeasure,
    captionParagraphs,
    maxCaptionRows,
    ...options
  } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (!Number.isSafeInteger(maxIterations) || maxIterations < 1 || maxIterations > 1000)
    return unavailable('InvalidPictureFlowBudget');
  let page = paginatePictureDocument(paragraphs, setting, [], measure, flows, options);
  if (page.state !== 'paginated') return page;
  const reservationOptions = { edgePolicy, captionMeasure, captionParagraphs, maxCaptionRows };
  let reserved = picturePageReservations(pictures, paragraphs, page.rows, reservationOptions);
  if (reserved.state !== 'reserved') return reserved;
  const signature = (value) => JSON.stringify(value.reservations);
  let previousReservations;
  // 예약은 입력 그림과 같은 순서입니다. 최초 배치보다 앞선 쪽은 허용하지 않습니다.
  const separable = pictures.map(
    (picture, i) => !reserved.reservations[i].fillsColumn && canSeparateAnchor(picture, paragraphs),
  );
  const anchorPages = reserved.reservations.map((item) => item.pageOrdinal);
  for (const [i, current] of reserved.reservations.entries())
    if (separable[i]) reserved.reservations[i] = paperReservation(pictures[i], current, page);
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    page = paginatePictureDocument(paragraphs, setting, reserved.reservations, measure, flows, {
      ...options,
      minimumRowPage(row) {
        let minimum = options.minimumRowPage?.(row) ?? 0;
        if (!Number.isSafeInteger(minimum) || minimum < 0) return NaN;
        for (let i = 0; i < pictures.length; i++) {
          const picture = pictures[i];
          if (
            picture.section === row.section &&
            picture.paragraph === row.paragraph &&
            row.startUnit <= picture.anchorUnit &&
            picture.anchorUnit < row.endUnit
          )
            minimum = Math.max(minimum, anchorPages[i]);
        }
        return minimum;
      },
    });
    if (page.state !== 'paginated') return page;
    const next = picturePageReservations(pictures, paragraphs, page.rows, reservationOptions);
    if (next.state !== 'reserved') return next;
    for (const [i, current] of next.reservations.entries()) {
      const prior = reserved.reservations[i];
      if (separable[i]) next.reservations[i] = paperReservation(pictures[i], current, page, prior);
      // 자기 그림을 피하다가 경계를 넘긴 표식이 제자리로 돌아와도 두 쪽을 오가지 않습니다.
      if (
        separable[i] &&
        next.reservations[i] === current &&
        prior.pageOrdinal === current.pageOrdinal + 1 &&
        page.pages.some((p) => p.ordinal === prior.pageOrdinal)
      ) {
        if (prior.deferredFromPreviousPage) next.reservations[i] = prior;
        else anchorPages[i] = prior.pageOrdinal;
      }
      anchorPages[i] = Math.max(
        anchorPages[i],
        next.reservations[i].pageOrdinal - (separable[i] ? 1 : 0),
      );
    }
    if (signature(next) === signature(reserved))
      return {
        ...page,
        pictureReservations: next.reservations,
        pictureFlowIterations: iteration + 1,
        ...(next.captionRows ? { pictureCaptionRows: next.captionRows } : {}),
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
