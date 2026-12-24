import { layoutPageContent } from './page-content-layout.mjs';
import { selectMemoPane } from './memo-pane-content.mjs';
import { attachMemoPane } from './memo-pane-layout.mjs';
import { layoutDrawingWrapBody } from './drawing-wrap-body-flow.mjs';
import { resolveComponentWrapReservations } from './component-wrap-reservations.mjs';
import { drawingCollisionInventory } from './drawing-collision-inventory.mjs';
import { projectFloatingObjectPage } from './ole-page-projection.mjs';
import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { pictureTextMeasure } from './picture-text-measurement.mjs';
import { picturePositionKey } from './picture-inline.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { unplacedObjectCandidates, withoutObjects } from './unplaced-objects.mjs';

const MAX_ATTEMPTS = 48;
const PARAGRAPH_BUDGET = 16000;
const paginated = (layout) => layout.state === 'paginated';
const inlineItem = (object) => {
  const g = object.source?.geometry;
  return g?.treat_as_character === true && g.width > 0 && g.height > 0
    ? { picture: object, width: hwpUnitPixels(g.width), height: hwpUnitPixels(g.height) }
    : null;
};

// 큰 문서는 배치 한 번이 비싸므로 시도 횟수를 문단 수에 맞춰 줄입니다.
const attemptBudget = (content) =>
  Math.min(MAX_ATTEMPTS, Math.max(4, Math.floor(PARAGRAPH_BUDGET / content.paragraphs.length)));

/** Everything the choice of objects depends on except the text around them. */
const objectSignature = (content, objects) =>
  JSON.stringify([
    objects.map(({ id, source, inCell }) => [
      id,
      source && [source.geometry, source.position, source.flow],
      inCell,
    ]),
    (content.tables ?? []).map((table) => [table.section, table.tableNode, table.sourceGeometry]),
    content.pageSettings,
  ]);

/**
 * Keeps the page view when some objects cannot be placed. The strict layout always decides
 * first. Only objects without text or tables are taken out, as few as possible, and the body
 * still leaves their stored size free. The returned function belongs to one view: while only
 * text changes it repeats the last choice instead of searching again.
 */
export function createPlaceholderPageLayout() {
  const layoutBody = createPlaceholderBodyLayout();
  return (content, measure, maxRows, options) => {
    const memos = selectMemoPane(content);
    if (memos.state !== 'selected' || !memos.groups.length)
      return layoutBody(content, measure, maxRows, options);
    const layout = layoutBody(memos.content, measure, maxRows, options);
    return paginated(layout) ? attachMemoPane(layout, memos, measure, { maxRows }) : layout;
  };
}

function createPlaceholderBodyLayout() {
  let known;
  return (content, measure, maxRows, options) => {
    // 모든 개체를 놓을 수 있는 문서는 고르는 비용 없이 지나갑니다.
    if (known?.paginated && !known.selected.size) {
      const layout = layoutPageContent(content, measure, maxRows, options);
      if (paginated(layout)) return layout;
    }
    const objects = unplacedObjectCandidates(content);
    const attempt = (selected) =>
      selected.size
        ? layoutAround(
            content,
            objects.filter((object) => selected.has(object.id)),
            measure,
            maxRows,
            options,
          )
        : layoutPageContent(content, measure, maxRows, options);
    if (!objects.length) return attempt(new Set());
    const signature = objectSignature(content, objects);
    if (known?.signature === signature) {
      const layout = attempt(known.selected);
      if (paginated(layout) || !known.paginated) return layout;
    }
    const result = searchLayout(objects, attempt, attemptBudget(content));
    known = result.pending ? undefined : { signature, ...result, layout: undefined };
    return result.layout;
  };
}

function searchLayout(objects, layoutWithout, budget) {
  const attempts = new Map();
  const attempt = (selected) => {
    const id = [...selected].join();
    if (!attempts.has(id)) attempts.set(id, layoutWithout(selected));
    return attempts.get(id);
  };
  // 순수 OLE은 그릴 자료가 없으므로 처음부터 자리만 둡니다.
  const initial = new Set(objects.filter((o) => o.kind === 'oles').map((o) => o.id));
  const first = attempt(initial);
  const failed = { layout: first, selected: initial, paginated: paginated(first) };
  if (failed.paginated || initial.size === objects.length) return failed;
  if (first.error?.startsWith('Pending')) return { ...failed, pending: true };
  const selected = new Set(initial);
  for (let layout = first; attempts.size < budget;) {
    const next =
      reportedObject(objects, selected, layout) ??
      searchObject(objects, selected, attempt, () => attempts.size < budget);
    if (next === undefined) return failed;
    selected.add(next);
    layout = attempt(selected);
    if (paginated(layout)) return { layout, selected, paginated: true };
  }
  return failed;
}

function reportedObject(objects, selected, failure) {
  const nodes = [failure.pictureNode, failure.drawingNode, failure.containerNode, failure.rootNode];
  return objects.find(
    (object) =>
      !selected.has(object.id) &&
      (failure.section === undefined || failure.section === object.section) &&
      nodes.some(
        (node) => node !== undefined && (node === object.node || object.nodes.includes(node)),
      ),
  )?.id;
}

/** An object whose removal helps: the first one that breaks the layout of the objects before it. */
function searchObject(objects, selected, attempt, affordable) {
  const order = objects.filter((object) => !selected.has(object.id));
  const keeping = (count) =>
    paginated(attempt(new Set([...selected, ...order.slice(count).map((o) => o.id)])));
  // 남은 개체의 종류에 따라 배치 경로가 달라지므로, 모두 빼서 안 되면 하나씩 빼 봅니다.
  if (!keeping(0))
    return order.find(
      (object) => affordable() && paginated(attempt(new Set([...selected, object.id]))),
    )?.id;
  let kept = 0,
    broken = order.length;
  while (broken - kept > 1 && affordable()) {
    const middle = (kept + broken) >> 1;
    if (keeping(middle)) kept = middle;
    else broken = middle;
  }
  return broken - kept > 1 ? undefined : order[kept].id;
}

function layoutAround(content, objects, measure, maxRows, options) {
  const inline = objects.filter(inlineItem),
    floating = objects.filter((object) => !inlineItem(object));
  const body = {
    ...withoutObjects(content, objects),
    // 뺀 개체의 자리 글자도 주인이 있어야 표가 든 문단을 배치할 수 있습니다.
    floatingDrawingAnchors: [
      ...(content.floatingDrawingAnchors ?? []),
      ...floating.map(({ section, paragraph, anchorUnit, node }) => ({
        section,
        paragraph,
        anchorUnit,
        node,
      })),
    ],
  };
  const bodyMeasure = pictureTextMeasure(
    new Map(
      inline.map((o) => [picturePositionKey(o.section, o.paragraph, o.anchorUnit), inlineItem(o)]),
    ),
    floating,
    measure,
  );
  const layoutBody = (flow) =>
    layoutPageContent(body, bodyMeasure, maxRows, { ...options, ...flow });
  const reserved = floating.filter(
    (object) => !object.inCell && [0, 1].includes(object.source?.flow.text_wrap),
  );
  let layout = reserved.length
    ? layoutReserved(body, reserved, bodyMeasure, layoutBody)
    : layoutBody({});
  // 다른 개체의 배치와 겹쳐 자리를 비울 수 없으면 본문 위에 놓습니다.
  if (reserved.length && !paginated(layout)) layout = layoutBody({});
  if (!paginated(layout) || layout.limited) return layout;
  const shifted = new Map(
    (layout.placeholderReservations ?? []).map((row) => [`${row.section}:${row.drawingNode}`, row]),
  );
  const result = { ...layout };
  delete result.placeholderReservations;
  return {
    ...result,
    objectCoverage: 'incomplete',
    unrenderedObjects: [
      ...(result.unrenderedObjects ?? []),
      ...objects.map(({ section, node, kind }) => ({ section, node, kind })),
    ],
    objectPlaceholders: objects.map((object) => {
      const { section, node, nodes, kind, paragraph, anchorUnit, inCell } = object;
      const placed =
        shifted.get(object.id) ??
        (inlineItem(object)
          ? inlineRectangle(object, layout.rows)
          : projectFloatingObjectPage({ ...object, state: 'located' }, body.paragraphs, layout));
      return {
        section,
        node,
        nodes,
        kind,
        paragraph,
        anchorUnit,
        inCell,
        ...(placed?.rectangle
          ? { rectangle: placed.rectangle, pageOrdinal: placed.pageOrdinal }
          : { rectangle: null }),
      };
    }),
  };
}

function layoutReserved(body, objects, measure, layoutBody) {
  const result = layoutDrawingWrapBody(
    objects.map((object) => ({
      section: object.section,
      drawingNode: object.node,
      hostParagraph: object.paragraph,
      anchorUnit: object.anchorUnit,
      source: object.source,
    })),
    body.paragraphs,
    (flow) => {
      const layout = layoutBody(flow);
      return layout.drawingWrapReservations?.length || layout.chartWrapReservations?.length
        ? { state: 'unavailable', error: 'UnsupportedNestedPlaceholderFlow' }
        : layout;
    },
    {
      measure,
      resolveReservations(layout) {
        const reservation = resolveComponentWrapReservations(
          objects.map((object) => ({ ...object, state: 'located' })),
          body.paragraphs,
          layout,
          drawingCollisionInventory(body, layout),
          projectFloatingObjectPage,
          'placeholder',
        );
        return reservation.state === 'reserved'
          ? {
              ...reservation,
              reservations: reservation.reservations.map(({ node, ...row }) => ({
                ...row,
                drawingNode: node,
              })),
            }
          : reservation;
      },
    },
  );
  if (!paginated(result)) return result;
  const layout = { ...result, placeholderReservations: result.drawingWrapReservations };
  delete layout.drawingWrapReservations;
  delete layout.drawingWrapIterations;
  return layout;
}

function inlineRectangle(object, rows) {
  const index = rows.findIndex(
    (row) =>
      row.kind === 'text' &&
      row.section === object.section &&
      row.paragraph === object.paragraph &&
      row.startUnit <= object.anchorUnit &&
      row.endUnit > object.anchorUnit,
  );
  const placed =
    index < 0 ? null : inlinePictureRowPlacement(inlineItem(object), rows[index], index);
  return placed?.state === 'placed'
    ? { rectangle: placed.rectangle, pageOrdinal: rows[index].pageOrdinal }
    : null;
}
