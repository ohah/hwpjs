import { withListDrawings } from './list-drawings.mjs';
import { layoutPageContent } from './page-content-layout.mjs';
import { captionTablesInFlow } from './caption-table-flow.mjs';
import { chartCaptionsInFlow } from './chart-caption-flow.mjs';
import { equationCaptionsInFlow } from './equation-caption-flow.mjs';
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
import { placedCaptionRows, withCaptionRoom } from './placeholder-captions.mjs';
import { placePlaceholderPaint } from './placeholder-paint-places.mjs';
import { layoutPlacedObjectText } from './placeholder-text-layout.mjs';
import { captionedPictureFrames } from './captioned-picture-frames.mjs';
import { alignCellsToObjects, tablesWithObjectRoom } from './cell-object-alignment.mjs';

const layoutStrict = withListDrawings(layoutPageContent);
const MAX_ATTEMPTS = 48;
const PARAGRAPH_BUDGET = 16000;
const paginated = (layout) => layout.state === 'paginated';
const inlineItem = (object) => {
  const g = object.source?.geometry;
  if (g?.treat_as_character !== true || !(g.width > 0) || !(g.height > 0)) return null;
  const margins = object.source.flow?.outside_margins,
    [left, right, top, bottom] =
      Array.isArray(margins) && margins.length === 4 ? margins.map(hwpUnitPixels) : [0, 0, 0, 0];
  const width = hwpUnitPixels(g.width),
    height = hwpUnitPixels(g.height);
  return {
    picture: object,
    width: width + left + right,
    height: height + top + bottom,
    inner: { x: left, y: top, width, height },
  };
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
 * first. Objects without text or tables are taken out next, as few as possible, and then those
 * with text. The body leaves their stored size free, and the text goes back into that place once
 * the pages are known. The returned function belongs to one view: while only
 * text changes it repeats the last choice instead of searching again.
 */
export function createPlaceholderPageLayout() {
  const layoutObjects = createPlaceholderBodyLayout();
  // How the last pages were made, so that a part of the document can be laid out the same way.
  let choice = null;
  const layoutBody = (content, measure, maxRows, options) => {
    const frames = captionedPictureFrames(content, measure, maxRows);
    if (!frames) {
      const layout = layoutObjects(content, measure, maxRows, options);
      choice = { way: 'objects', selected: layoutObjects.selected() };
      return layout;
    }
    const layout = layoutPageContent(content, measure, maxRows, options);
    choice = { way: 'plain', selected: new Set() };
    if (paginated(layout) || layout.error?.startsWith('Pending')) return layout;
    const framed = layoutObjects(frames.content, measure, maxRows, options);
    if (!paginated(framed)) return layout;
    choice = { way: 'framed', selected: layoutObjects.selected() };
    return frames.complete(framed);
  };
  const layoutPages = (source, measure, maxRows, options) => {
    choice = null;
    const content = equationCaptionsInFlow(chartCaptionsInFlow(captionTablesInFlow(source)));
    const memos = selectMemoPane(content);
    if (memos.state !== 'selected' || !memos.groups.length)
      return layoutBody(content, measure, maxRows, options);
    const layout = layoutBody(memos.content, measure, maxRows, options);
    choice = null;
    return paginated(layout) ? attachMemoPane(layout, memos, measure, { maxRows }) : layout;
  };
  layoutPages.choice = () => choice;
  return layoutPages;
}

/** Lays out a part of a document as `choice` says the whole one was. */
export function layoutPlaceholderPart(source, measure, options, { way, selected }) {
  const content = equationCaptionsInFlow(chartCaptionsInFlow(captionTablesInFlow(source)));
  if (way === 'plain') return layoutPageContent(content, measure, undefined, options);
  const frames = way === 'framed' ? captionedPictureFrames(content, measure) : null,
    body = frames ? frames.content : content;
  const objects = selected.size
    ? unplacedObjectCandidates(body).filter((object) => selected.has(object.id))
    : [];
  const layout = objects.length
    ? layoutAround(body, objects, measure, undefined, options)
    : layoutStrict(body, measure, undefined, options);
  return frames && paginated(layout) ? frames.complete(layout) : layout;
}

function createPlaceholderBodyLayout() {
  let known,
    selected = new Set();
  const layoutObjects = (content, measure, maxRows, options) => {
    selected = new Set();
    // 모든 개체를 놓을 수 있는 문서는 고르는 비용 없이 지나갑니다.
    if (known?.paginated && !known.selected.size) {
      const layout = layoutStrict(content, measure, maxRows, options);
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
        : layoutStrict(content, measure, maxRows, options);
    if (!objects.length) return attempt(new Set());
    const signature = objectSignature(content, objects);
    if (known?.signature === signature) {
      const layout = attempt(known.selected);
      selected = known.selected;
      if (paginated(layout) || !known.paginated) return layout;
    }
    const bare = objects.filter((object) => !object.texts),
      budget = attemptBudget(content);
    let result = bare.length
      ? searchLayout(bare, attempt, budget)
      : { layout: attempt(new Set()), selected: new Set() };
    if (!bare.length) result.paginated = paginated(result.layout);
    if (!result.paginated && !result.pending && bare.length < objects.length)
      result = searchLayout(objects, attempt, budget, result);
    known = result.pending ? undefined : { signature, ...result, layout: undefined };
    selected = result.selected;
    return result.layout;
  };
  layoutObjects.selected = () => selected;
  return layoutObjects;
}

const SEARCH_MILLISECONDS = 4000;

function searchLayout(objects, layoutWithout, budget, previous) {
  const attempts = new Map(),
    started = performance.now();
  let best = null,
    longest = 0;
  // A long document is shown with more boxes rather than searched for the fewest. An attempt that
  // would end after the time is not begun.
  const affordable = () =>
    attempts.size < budget &&
    !(best && performance.now() - started + longest > SEARCH_MILLISECONDS);
  const attempt = (selected) => {
    const id = [...selected].join();
    if (!attempts.has(id)) {
      const begun = performance.now(),
        layout = layoutWithout(selected);
      longest = Math.max(longest, performance.now() - begun);
      attempts.set(id, layout);
      if (paginated(layout) && (!best || selected.size < best.selected.size))
        best = { layout, selected: new Set(selected), paginated: true };
    }
    return attempts.get(id);
  };
  // 순수 OLE은 그릴 자료가 없으므로 처음부터 자리만 둡니다.
  const initial = new Set(objects.filter((o) => o.kind === 'oles').map((o) => o.id));
  if (previous && previous.selected.size === initial.size)
    attempts.set([...initial].join(), previous.layout);
  const first = attempt(initial);
  const failed = { layout: first, selected: initial, paginated: paginated(first) };
  if (failed.paginated || initial.size === objects.length) return failed;
  if (first.error?.startsWith('Pending')) return { ...failed, pending: true };
  const selected = new Set(initial);
  for (let layout = first; affordable();) {
    const next =
      reportedObject(objects, selected, layout) ??
      searchObject(objects, selected, attempt, affordable);
    if (next === undefined) break;
    selected.add(next);
    layout = attempt(selected);
    if (paginated(layout)) return { layout, selected, paginated: true };
  }
  // 시도 횟수를 다 쓰면 그때까지 성공한 것 중 개체를 가장 적게 뺀 배치를 씁니다.
  if (!best) attempt(new Set(objects.map((object) => object.id)));
  return best ?? failed;
}

function reportedObject(objects, selected, failure) {
  const nodes = [failure.pictureNode, failure.drawingNode, failure.containerNode, failure.rootNode];
  return objects.find(
    (object) =>
      !selected.has(object.id) &&
      (failure.section === undefined || failure.section === object.section) &&
      (nodes.some(
        (node) => node !== undefined && (node === object.node || object.nodes.includes(node)),
      ) ||
        (failure.anchorUnit !== undefined &&
          failure.anchorUnit === object.anchorUnit &&
          failure.paragraph === object.paragraph)),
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

const anchorOf = ({ section, paragraph, anchorUnit, node }) => ({
  section,
  paragraph,
  anchorUnit,
  node,
});

/** The column of an object in a table cell is the cell, which its paragraph fills. */
function inCellColumn(object) {
  const relations = object.source?.position?.relations;
  if (!object.inCell || relations?.[1] !== 2) return object;
  const [vertical, , ...alignments] = relations;
  const position = { ...object.source.position, relations: [vertical, 3, ...alignments] };
  return { ...object, source: { ...object.source, position } };
}

/** Rows cut at the edge of the paper stand where they stood, so an object can hang from them. */
const withoutPaperClip = (layout) =>
  layout.rows.some((row) => row.pageClip !== undefined)
    ? { ...layout, rows: layout.rows.map((row) => ({ ...row, pageClip: undefined })) }
    : layout;

/**
 * A line below a table of its own paragraph begins behind the anchor of that table and has no
 * height when it holds nothing else. An object of the paragraph still hangs from it.
 */
function withTableAnchors(paragraphs, layout) {
  const texts = new Map(paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row.text]));
  const ends = new Map();
  let changed = false;
  const rows = layout.rows.map((row) => {
    if (row.kind !== 'text') return row;
    const id = `${row.section}:${row.paragraph}`;
    const from = ends.get(id) ?? 0;
    ends.set(id, Math.max(from, row.endUnit));
    // A line that holds nothing but anchors has no height either, wherever it stands.
    const bare = !row.textHeight && /^\ufffc+$/.test(row.text);
    const before = texts.get(id)?.slice(from, row.startUnit) ?? '';
    const behindTable = before && !/[^\ufffc]/.test(before);
    if (!behindTable && !bare) return row;
    changed = true;
    return {
      ...row,
      ...(behindTable && { startUnit: from, text: before + row.text }),
      textHeight: row.textHeight || 1,
    };
  });
  return changed ? { ...layout, rows } : layout;
}

function layoutAround(content, selected, measure, maxRows, options) {
  // What stands on a line of another object's text goes with that text.
  const inside = new Set(
    selected.flatMap(({ section, texts = [] }) =>
      texts.flatMap((shape) =>
        content.paragraphs
          .filter(
            (row) => row.section === section && row.drawingText?.drawingNode === shape.drawingNode,
          )
          .map((row) => `${section}:${row.paragraph}`),
      ),
    ),
  );
  const objects = selected
    .filter(({ section, paragraph }) => !inside.has(`${section}:${paragraph}`))
    .map((object) => withCaptionRoom(content, inCellColumn(object), measure, maxRows));
  const inline = objects.filter(inlineItem),
    floating = objects.filter((object) => !inlineItem(object));
  const body = {
    ...withoutObjects(content, objects),
    // 뺀 개체의 자리 글자도 주인이 있어야 표가 든 문단을 배치할 수 있습니다.
    floatingDrawingAnchors: [...(content.floatingDrawingAnchors ?? []), ...floating.map(anchorOf)],
    inlineObjectAnchors: [
      ...(content.inlineObjectAnchors ?? []),
      // These places are filled in below, once the pages are known.
      ...inline
        .filter((object) => !object.inCell && !object.inShape)
        .map((object) => ({ ...anchorOf(object), placedLater: true })),
    ],
  };
  const bodyMeasure = pictureTextMeasure(
    new Map(
      inline.map((o) => [picturePositionKey(o.section, o.paragraph, o.anchorUnit), inlineItem(o)]),
    ),
    floating,
    measure,
  );
  const layoutBody = (flow, source = body) =>
    layoutPageContent(source, bodyMeasure, maxRows, { ...options, ...flow });
  const reserved = floating.filter(
    (object) => !object.inCell && [0, 1].includes(object.source?.flow.text_wrap),
  );
  const layoutAll = (source) => {
    const layout = reserved.length
      ? layoutReserved(source, reserved, bodyMeasure, (flow) => layoutBody(flow, source))
      : layoutBody({}, source);
    // 다른 개체의 배치와 겹쳐 자리를 비울 수 없으면 본문 위에 놓습니다.
    return reserved.length && !paginated(layout) ? layoutBody({}, source) : layout;
  };
  let layout = layoutAll(body);
  if (!paginated(layout) || layout.limited) return layout;
  const tables = tablesWithObjectRoom(body, floating, layout);
  if (tables) {
    const roomy = layoutAll({ ...body, tables });
    if (paginated(roomy) && !roomy.limited) layout = roomy;
  }
  layout = alignCellsToObjects(content, floating, layout);
  const shifted = new Map(
    (layout.placeholderReservations ?? []).map((row) => [`${row.section}:${row.drawingNode}`, row]),
  );
  const anchored = withTableAnchors(body.paragraphs, withoutPaperClip(layout));
  const places = objects.map((object) => {
    const place =
      shifted.get(object.id) ??
      (inlineItem(object)
        ? inlineRectangle(object, layout.rows)
        : projectFloatingObjectPage({ ...object, state: 'located' }, body.paragraphs, anchored));
    return place?.rectangle
      ? { object, rectangle: place.rectangle, pageOrdinal: place.pageOrdinal }
      : { object, rectangle: null };
  });
  const captions = placedCaptionRows(places, layout.rows);
  if (captions.length) layout = { ...layout, rows: [...layout.rows, ...captions] };
  layout = placePlaceholderPaint(content, layout, places);
  const text = layoutPlacedObjectText(content, places, layout, measure, maxRows),
    result = { ...text.layout };
  delete result.placeholderReservations;
  return {
    ...result,
    objectCoverage: 'incomplete',
    unrenderedObjects: [
      ...(result.unrenderedObjects ?? []),
      ...objects
        .filter((object) => !object.texts || text.missing.has(object.id))
        .map(({ section, node, kind }) => ({ section, node, kind })),
    ],
    objectPlaceholders: places.map(({ object, rectangle, pageOrdinal }) => {
      const { id, section, node, nodes, kind, paragraph, anchorUnit, inCell, texts } = object;
      return {
        section,
        node,
        nodes,
        kind,
        paragraph,
        anchorUnit,
        inCell,
        ...(rectangle ? { rectangle, pageOrdinal } : { rectangle: null }),
        ...(texts && !text.missing.has(id) ? { textPlaced: true } : {}),
      };
    }),
  };
}

/** The strict layout has given up already, so what is not known to take room takes none. */
function knownCollisionInventory(content, layout) {
  const inventory = drawingCollisionInventory(content, layout);
  if (inventory.state === 'collected') return inventory;
  const pictures = (layout.flowPictures ?? [])
    .filter(({ rectangle, flow }) => rectangle && [0, 1].includes(flow?.textWrap))
    .map(({ section, pageOrdinal, pictureNode, rectangle }) => ({
      section,
      pageOrdinal,
      node: pictureNode,
      kind: 'picture',
      rectangle,
    }));
  const tables = (layout.tableCollisionFootprints ?? []).map((item) => ({
    ...item,
    kind: 'table',
    node: item.tableNode,
  }));
  return { state: 'collected', footprints: [...pictures, ...tables] };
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
      placeholders: true,
      resolveReservations(layout) {
        const reservation = resolveComponentWrapReservations(
          objects.map((object) => ({ ...object, state: 'located' })),
          body.paragraphs,
          withTableAnchors(body.paragraphs, withoutPaperClip(layout)),
          knownCollisionInventory(body, layout),
          projectFloatingObjectPage,
          'placeholder',
        );
        if (reservation.error === 'DrawingNeedsNextPage')
          return { ...reservation, error: 'PolygonNeedsNextPage', drawingNode: reservation.node };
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
  const item = inlineItem(object),
    placed = index < 0 ? null : inlinePictureRowPlacement(item, rows[index], index);
  if (placed?.state !== 'placed') return null;
  const { x, y } = placed.rectangle;
  return {
    rectangle: { ...item.inner, x: x + item.inner.x, y: y + item.inner.y },
    pageOrdinal: rows[index].pageOrdinal,
  };
}
