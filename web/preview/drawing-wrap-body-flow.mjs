import { pageVisibleRectangle } from './page-visible-rectangle.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { placeFloatingDrawing, drawingPagePlacementOptions } from './drawing-placement.mjs';
import { intersectPictureLineRegions } from './picture-line-intersections.mjs';
import { paginateReservedBodyRows } from './reserved-body-pagination.mjs';
import { drawingHasOwnWrap } from './drawing-own-wrap.mjs';
import { rowLeft, isZeroAdvanceTextAnchor } from './row-geometry.mjs';
import { shownRowHeight } from './page-row-extents.mjs';
import { sharesOwnLine } from './object-own-line.mjs';

// 반복마다 원본 본문을 재조판합니다. 이전 출력 행을 직접 이동하지 않습니다.
// `placeholders`는 엄격한 배치가 실패한 뒤의 최선입니다. 자리가 모자란 개체는 문단과 함께 다음 쪽으로
// 보내고, 피하지 못한 줄이 남아도 받아들입니다.
export function layoutDrawingWrapBody(
  drawings,
  paragraphs,
  layoutBody,
  { maxIterations = 32, measure, resolveReservations, placeholders = false, paragraphFlows } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (!Number.isSafeInteger(maxIterations) || maxIterations < 1 || maxIterations > 1000)
    return unavailable('InvalidDrawingWrapBudget');
  const wrapped = drawings.filter(drawingHasOwnWrap);
  const lineAnchors = new Map(
    wrapped
      .filter((d) => d.source.columnAnchorLine)
      .map((d) => [`${d.section}:${d.hostParagraph}`, d.anchorUnit]),
  );
  const square = wrapped.some((drawing) => drawing.source.flow.text_wrap === 0);
  if (
    (square && typeof measure !== 'function') ||
    (resolveReservations !== undefined && typeof resolveReservations !== 'function')
  )
    return unavailable('InvalidDrawingWrapMeasurement');
  let body = layoutBody({});
  if (!wrapped.length || body.state !== 'paginated' || body.limited) return body;
  const reservations = (layout) => {
    if (resolveReservations) return resolveReservations(layout);
    const rows = layout.rows;
    const result = [];
    for (const drawing of wrapped) {
      const reference = drawingPageReference(drawing, paragraphs, rows);
      if (reference.state !== 'selected') return reference;
      const placed = placeFloatingDrawing(drawing, reference.boxes, drawingPagePlacementOptions);
      if (placed.state !== 'placed') return unavailable(placed.state);
      const flow = drawing.source.flow;
      result.push({
        section: drawing.section,
        drawingNode: drawing.drawingNode,
        hostParagraph: drawing.hostParagraph,
        pageOrdinal: reference.host.pageOrdinal,
        rectangle: placed.rectangle,
        flow: {
          textWrap: flow.text_wrap,
          textFlow: flow.text_flow,
          outsideMargins: flow.outside_margins,
        },
      });
    }
    return { state: 'reserved', reservations: result };
  };
  const signature = (value) => JSON.stringify(value.reservations);
  const anchorPages = new Map();
  const columnStarts = new Set(
    paragraphFlows
      ?.filter((flow) => flow.column_break === true && flow.page_break === false)
      .map((flow) => `${flow.section}:${flow.paragraph}`),
  );
  const deferred = new Set();
  const suffixPages = new Map();
  const bareHosts = new Set(
    paragraphs
      .filter((paragraph) => /^\ufffc*$/.test(paragraph.text))
      .map((paragraph) => `${paragraph.section}:${paragraph.paragraph}`),
  );
  // The empty line of its own paragraph is not pushed by such an object, so it need not be held.
  const standsStill = ({ section, hostParagraph, source }, { fillsColumn }) =>
    placeholders &&
    (source.flow.text_wrap === 1 || fillsColumn) &&
    bareHosts.has(`${section}:${hostParagraph}`);
  const deferPolygon = (failure) => {
    if (
      failure.error !== 'PolygonNeedsNextPage' ||
      !Number.isSafeInteger(failure.pageOrdinal) ||
      failure.pageOrdinal < 0
    )
      return false;
    const polygon = wrapped.find(
      (drawing) =>
        drawing.section === failure.section &&
        drawing.drawingNode === failure.drawingNode &&
        (placeholders || drawing.source.hwpxPolygon === true),
    );
    if (!polygon) return false;
    const owner =
      failure.deferDrawingNode === undefined
        ? polygon
        : drawings.find(
            (drawing) =>
              drawing.section === polygon.section &&
              drawing.drawingNode === failure.deferDrawingNode &&
              drawing.hostParagraph === polygon.hostParagraph &&
              drawing.anchorUnit > polygon.anchorUnit,
          );
    if (!owner) return false;
    const key = `${owner.section}:${owner.hostParagraph}`;
    // Objects that came down after it may stand in the way of a placeholder on its next page too.
    if ((deferred.has(key) && !placeholders) || (anchorPages.get(key) ?? 0) > failure.pageOrdinal)
      return false;
    deferred.add(key);
    const anchorRows = body.rows.filter(
      (row) =>
        row.kind === 'text' &&
        row.section === owner.section &&
        row.paragraph === owner.hostParagraph &&
        row.pageOrdinal === failure.pageOrdinal &&
        row.startUnit <= owner.anchorUnit &&
        owner.anchorUnit < row.endUnit,
    );
    const anchorRow = anchorRows.length === 1 ? anchorRows[0] : null;
    const hasEarlierPeer = (unit) =>
      drawings.some(
        (peer) =>
          peer.section === owner.section &&
          peer.hostParagraph === owner.hostParagraph &&
          peer.drawingNode !== owner.drawingNode &&
          peer.anchorUnit < unit,
      );
    const split =
      anchorRow && hasEarlierPeer(anchorRow.startUnit)
        ? anchorRow.startUnit
        : anchorRow && typeof measure === 'function' && hasEarlierPeer(owner.anchorUnit)
          ? owner.anchorUnit
          : 0;
    if (split > 0) {
      suffixPages.set(key, { unit: split, page: failure.pageOrdinal + 1 });
    } else anchorPages.set(key, failure.pageOrdinal + 1);
    return true;
  };
  const empty = { state: 'reserved', reservations: [] };
  let reserved = reservations(body);
  if (reserved.state !== 'reserved') {
    if (!deferPolygon(reserved)) return reserved;
    reserved = empty;
  }
  for (let iteration = 0; iteration < maxIterations; iteration++) {
    if (reserved.reservations.length) {
      wrapped.forEach((drawing, index) => {
        const key = `${drawing.section}:${drawing.hostParagraph}`;
        if (suffixPages.has(key) || standsStill(drawing, reserved.reservations[index])) return;
        // An object that moves to the next page alone leaves its paragraph on this one.
        if (reserved.reservations[index].deferred) {
          anchorPages.delete(key);
          return;
        }
        // The last line before an explicit column break can temporarily
        // spill into the next column while earlier wraps settle. Keep the
        // original floor for an object tied to the start of that column.
        if (
          placeholders &&
          columnStarts.has(key) &&
          drawing.anchorUnit === 0 &&
          drawing.source.flow.text_wrap === 0 &&
          drawing.source.position?.relations?.[0] === 2 &&
          drawing.source.position.relations[1] === 2 &&
          anchorPages.has(key)
        )
          return;
        anchorPages.set(
          key,
          Math.max(anchorPages.get(key) ?? 0, reserved.reservations[index].pageOrdinal),
        );
      });
    }
    let failure;
    // Cell cuts paginate growing prefixes of the same body. Discard line
    // measurements as soon as the reservations or the body pass change.
    const freeLines = placeholders && square ? new WeakMap() : undefined;
    body = layoutBody({
      ...(square || (suffixPages.size && typeof measure === 'function')
        ? {
            paginateRows: (rows, setting, flows, options, paginate) =>
              paginateReservedBodyRows(
                rows,
                setting,
                flows,
                paragraphs,
                reserved.reservations,
                measure,
                {
                  ...options,
                  freeLines,
                  splitUnit:
                    suffixPages.size || lineAnchors.size
                      ? (row) => {
                          const key = `${row.section}:${row.paragraph}`;
                          return suffixPages.get(key)?.unit ?? lineAnchors.get(key);
                        }
                      : undefined,
                },
                paginate,
              ),
          }
        : {}),
      minimumRowPage(row) {
        const key = `${row.section}:${row.paragraph}`;
        const suffix = suffixPages.get(key);
        if (suffix && row.kind === 'text' && row.startUnit >= suffix.unit) return suffix.page;
        return anchorPages.get(key) ?? 0;
      },
      rowY(row, context) {
        let y = context.y;
        // A line of nothing but anchors has no height, so no object stands in its way.
        if (shownRowHeight(row) === 0) return y;
        const local = reserved.reservations.filter(
          (item) =>
            item.section === row.section &&
            item.pageOrdinal === context.pageOrdinal &&
            !sharesOwnLine(row, item),
        );
        for (let attempt = 0; attempt <= local.length; attempt++) {
          const region = intersectPictureLineRegions(
            { x: context.column.x, y, width: context.column.width, height: shownRowHeight(row) },
            local,
            { wholeLine: row.kind === 'gap' },
          );
          if (region.state !== 'available') {
            failure = region.state;
            return NaN;
          }
          if (region.regions.length) return y;
          if (!Number.isFinite(region.nextY) || region.nextY <= y) {
            failure = 'InvalidDrawingWrapAdvance';
            return NaN;
          }
          y = region.nextY;
        }
        failure = 'DrawingWrapAdvanceLimit';
        return NaN;
      },
    });
    if (failure) return unavailable(failure);
    if (body.state !== 'paginated' || body.limited) return body;
    const next = reservations(body);
    if (next.state !== 'reserved') {
      if (!deferPolygon(next)) return next;
      reserved = empty;
      continue;
    }
    if (signature(next) === signature(reserved)) {
      // 재조판 하위 경로가 옵션을 무시했거나 표의 후속 배치가 예약을 침범하면
      // 성공으로 승격하지 않습니다. 본문 행과 표의 외곽을 모두 검사합니다.
      const occupied = placeholders
        ? []
        : [
            ...body.rows.filter(
              (row) => (row.kind === 'text' || row.kind === 'gap') && !isZeroAdvanceTextAnchor(row),
            ),
            ...(body.tableCollisionFootprints ?? []).map((item) => ({
              ...item.rectangle,
              tableNode: item.tableNode,
              height: item.rectangle.height - (item.sharedBelow ?? 0),
              section: item.section,
              pageOrdinal: item.pageOrdinal,
            })),
          ];
      for (const row of occupied) {
        if (row.transform !== undefined) return unavailable('UnsupportedDrawingWrapBodyTransform');
        // 문단 간격 행은 잉크 폭이 없지만 배치된 단 전체를 예약합니다.
        let bounds =
          row.kind === 'gap'
            ? {
                x: row.referenceBoxes?.column?.x,
                y: row.y,
                width: row.referenceBoxes?.column?.width,
                height: shownRowHeight(row),
              }
            : {
                x: rowLeft(row),
                y: row.y,
                width: row.width,
                height: shownRowHeight(row),
              };
        // 크기 고정 셀 바깥의 줄도 선택·저장을 위해 남아 있다. 보이는 영역만 충돌한다.
        if (row.pageClip !== undefined && bounds.width > 0 && bounds.height > 0) {
          const visible = pageVisibleRectangle(bounds, row.pageClip);
          if (visible.state === 'hidden') continue;
          if (visible.state !== 'visible') return unavailable('IncompleteDrawingWrapFlow');
          bounds = visible.rectangle;
        }
        const local = next.reservations.filter((item) => {
          if (
            item.section !== row.section ||
            item.pageOrdinal !== row.pageOrdinal ||
            sharesOwnLine(row, item)
          )
            return false;
          if (item.overlayTableNode === undefined) return true;
          // 글상자가 빈 칸 안에 놓이면 표와 그 칸만 자리를 공유한다.
          // 이웃 표의 다른 칸은 가로로도 닿아야 충돌한다.
          if (item.overlayTableNode === row.tableNode) return false;
          return (
            row.tableNode === undefined ||
            (item.rectangle.x < bounds.x + bounds.width &&
              bounds.x < item.rectangle.x + item.rectangle.width)
          );
        });
        const region = intersectPictureLineRegions(bounds, local);
        if (
          region.state !== 'available' ||
          region.regions.length !== 1 ||
          Math.abs(region.regions[0].x - bounds.x) > 1e-8 ||
          Math.abs(region.regions[0].width - bounds.width) > 1e-8
        )
          return {
            ...unavailable('IncompleteDrawingWrapFlow'),
            section: row.section,
            paragraph: row.paragraph,
            pageOrdinal: row.pageOrdinal,
            collisionBounds: bounds,
            collisionReservations: local,
          };
      }
      return {
        ...body,
        drawingWrapReservations: next.reservations,
        drawingWrapIterations: iteration + 1,
      };
    }
    reserved = next;
  }
  return {
    ...unavailable('DrawingWrapConvergenceLimit'),
    drawingWrapIterations: maxIterations,
    drawingWrapReservations: reserved.reservations,
  };
}
