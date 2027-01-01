import { layoutHwp5ControlledPages } from './hwp5-controlled-page-layout.mjs';
import { containPictureCaptions, pictureTableRows } from './picture-table-rows.mjs';
import { inlineEllipseLabels } from './inline-ellipse-labels.mjs';
import { drawingMayPrecedeTable } from './inline-table-host-anchors.mjs';
import { columnWrapSelection, layoutColumnNoteObjects } from './column-note-objects.mjs';
import { withListDrawings } from './list-drawings.mjs';
import { wrapOverflowingCaptions } from './overflowing-picture-captions.mjs';
import { layoutPageContent } from './page-content-layout.mjs';
import { layoutPageSections } from './page-section-layout.mjs';
import { captionTablesInFlow } from './caption-table-flow.mjs';
import { chartCaptionsInFlow } from './chart-caption-flow.mjs';
import { equationCaptionsInFlow } from './equation-caption-flow.mjs';
import { withOutlineWraps } from './outline-wrap.mjs';
import { withoutOrphanText } from './orphan-drawing-text.mjs';
import { withTouchingCells } from './spaced-cells.mjs';
import { withUnknownAnchors } from './unknown-anchors.mjs';
import { selectMemoPane } from './memo-pane-content.mjs';
import { attachMemoPane } from './memo-pane-layout.mjs';
import { layoutAroundObjects, withTableAnchors, withoutPaperClip } from './object-reservations.mjs';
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
    height: (object.source.frameHeight ?? height) + top + bottom,
    inner: { x: left, y: top, width, height },
  };
};

/** The document in the terms of the layout, and what makes the pages of the document from its own. */
const flowContent = (source, measure, maxRows) => {
  const { content, orphans } = withoutOrphanText(source),
    spaced = withTouchingCells(withOutlineWraps(pictureTableRows(content)));
  return {
    ...withUnknownAnchors(
      equationCaptionsInFlow(chartCaptionsInFlow(captionTablesInFlow(spaced.content))),
      measure,
    ),
    finish(layout) {
      if (!paginated(layout)) return layout;
      const pages = inlineEllipseLabels(source, spaced.separate(layout), measure, maxRows);
      return orphans.length
        ? {
            ...pages,
            objectCoverage: 'incomplete',
            unrenderedObjects: [...(pages.unrenderedObjects ?? []), ...orphans],
          }
        : pages;
    },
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
      source && [source.geometry, source.position, source.flow, source.frameHeight],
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
  const layoutObjects = createPlaceholderBodyLayout(),
    layoutSections = createSectionLayout();
  // How the last pages were made, so that a part of the document can be laid out the same way.
  let choice = null;
  const layoutBody = (content, measure, maxRows, options) => {
    const frames = captionedPictureFrames(content, measure, maxRows);
    if (!frames) {
      // Once the search budget runs out, replacing objects across the whole
      // document can drop a working section's picture reservations.
      const separate = hasIndependentPictureFlow(content);
      if (separate) {
        const strict = layoutStrict(content, measure, maxRows, options);
        if (paginated(strict) || strict.error?.startsWith('Pending')) {
          choice = { way: 'objects', selected: new Set() };
          return strict;
        }
        const parts = layoutSections(content, measure, maxRows, options);
        if (paginated(parts) || parts.error?.startsWith('Pending')) {
          choice = { way: 'objects', selected: layoutSections.selected() };
          return parts;
        }
      }
      const layout = layoutObjects(content, measure, maxRows, options);
      choice = { way: 'objects', selected: layoutObjects.selected() };
      if (separate || paginated(layout) || !standsInSections(content, layout)) return layout;
      const sections = layoutSections(content, measure, maxRows, options);
      if (!paginated(sections)) return layout;
      choice = { way: 'objects', selected: layoutSections.selected() };
      return sections;
    }
    const layout = layoutPageContent(content, measure, maxRows, options);
    choice = { way: 'plain', selected: new Set() };
    if (paginated(layout) || layout.error?.startsWith('Pending')) return layout;
    const framed = layoutObjects(frames.content, measure, maxRows, options);
    if (!paginated(framed)) return layout;
    choice = { way: 'framed', selected: layoutObjects.selected() };
    return frames.complete(framed);
  };
  const layoutPages = (source, sourceMeasure, maxRows, options) => {
    choice = null;
    const { content, measure, finish } = flowContent(source, sourceMeasure, maxRows);
    const memos = selectMemoPane(content);
    if (memos.state !== 'selected' || !memos.groups.length)
      return finish(layoutBody(content, measure, maxRows, options));
    const layout = layoutBody(memos.content, measure, maxRows, options);
    choice = null;
    return paginated(layout) ? finish(attachMemoPane(layout, memos, measure, { maxRows })) : layout;
  };
  layoutPages.choice = () => choice;
  return layoutPages;
}

/** Lays out a part of a document as `choice` says the whole one was. */
export function layoutPlaceholderPart(source, sourceMeasure, options, { way, selected }) {
  const { content, measure, finish } = flowContent(source, sourceMeasure);
  if (way === 'plain') return finish(layoutPageContent(content, measure, undefined, options));
  const frames = way === 'framed' ? captionedPictureFrames(content, measure) : null,
    body = frames ? frames.content : content;
  const objects = selected.size
    ? unplacedObjectCandidates(body).filter((object) => selected.has(object.id))
    : [];
  const layout = objects.length
    ? layoutAround(body, objects, measure, undefined, options)
    : layoutStrict(body, measure, undefined, options);
  return finish(frames && paginated(layout) ? frames.complete(layout) : layout);
}

function keepsColumnText(layout, previous) {
  return (
    layout.columnObjectsWrapped &&
    !layout.limited &&
    layout.objectPlaceholders?.every(
      (object) => previous.has(`${object.section}:${object.node}`) || object.textPlaced,
    )
  );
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
      if (
        !known.paginated ||
        (paginated(layout) && (!known.previous || keepsColumnText(layout, known.previous)))
      )
        return layout;
    }
    const bare = objects.filter((object) => !object.texts),
      budget = attemptBudget(content);
    let result = bare.length
      ? searchLayout(bare, attempt, budget)
      : { layout: attempt(new Set()), selected: new Set() };
    if (!bare.length) result.paginated = paginated(result.layout);
    if (!result.paginated && !result.pending && bare.length < objects.length)
      result = searchLayout(objects, attempt, budget, result);
    if (result.canWrap && result.layout.pageLayoutMode === 'notes-apart') {
      const together = columnWrapSelection(content, objects, result.selected);
      if (together) {
        const combined = attempt(together);
        if (paginated(combined) && keepsColumnText(combined, result.selected))
          result = {
            layout: combined,
            selected: together,
            paginated: true,
            previous: result.selected,
          };
      }
    }
    known = result.pending ? undefined : { signature, ...result, layout: undefined };
    selected = result.selected;
    return result.layout;
  };
  layoutObjects.selected = () => selected;
  return layoutObjects;
}

/** Whether each section can be laid out alone. Notes at the end of the document join them. */
const standsInSections = (content, layout) =>
  content.pageSettings?.length > 1 &&
  !layout?.error?.startsWith('Pending') &&
  !content.paragraphFlows?.some((flow) => flow.host === 'endnote');

function hasIndependentPictureFlow(content) {
  if (content.format !== 'hwpx' || !standsInSections(content)) return false;
  const picture = content.pictures?.find(
    (p) => p.geometry?.treatAsCharacter === false && [0, 1].includes(p.flow?.textWrap),
  );
  return (
    picture !== undefined &&
    unplacedObjectCandidates(content).some((object) => object.section !== picture.section)
  );
}

/**
 * In a document of several sections, what one of them cannot place does not touch the others. Each
 * has its own choice of objects to leave out.
 */
function createSectionLayout() {
  const layouts = new Map();
  let selected;
  const layoutSections = (content, measure, maxRows, options) => {
    selected = new Set();
    return layoutPageSections(content, measure, maxRows, (part, partMeasure, rows) => {
      const section = part.pageSettings[0].section_ordinal;
      if (!layouts.has(section)) layouts.set(section, createPlaceholderBodyLayout());
      const layout = layouts.get(section);
      const result = layout(part, partMeasure, rows, options);
      for (const id of layout.selected()) selected.add(id);
      return result;
    });
  };
  layoutSections.selected = () => selected;
  return layoutSections;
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
  if (failed.paginated) return { ...failed, canWrap: affordable() };
  if (initial.size === objects.length) return failed;
  if (first.error?.startsWith('Pending')) return { ...failed, pending: true };
  const selected = new Set(initial);
  for (let layout = first; affordable();) {
    const next =
      reportedObject(objects, selected, layout) ??
      searchObject(objects, selected, attempt, affordable);
    if (next === undefined) break;
    selected.add(next);
    layout = attempt(selected);
    if (paginated(layout)) return { layout, selected, paginated: true, canWrap: affordable() };
  }
  // 시도 횟수를 다 쓰면 그때까지 성공한 것 중 개체를 가장 적게 뺀 배치를 씁니다.
  if (!best) attempt(new Set(objects.map((object) => object.id)));
  return best ? { ...best, canWrap: affordable() } : failed;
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

const anchorOf = (object) => ({
  section: object.section,
  paragraph: object.paragraph,
  anchorUnit: object.anchorUnit,
  node: object.node,
  ...(object.kind === 'drawings' && !object.inCell && drawingMayPrecedeTable(object)
    ? { independent: true }
    : {}),
});

/** The column of an object in a table cell is the cell, which its paragraph fills. */
function inCellColumn(object) {
  const relations = object.source?.position?.relations;
  if (!object.inCell || relations?.[1] !== 2) return object;
  const [vertical, , ...alignments] = relations;
  const position = { ...object.source.position, relations: [vertical, 3, ...alignments] };
  // Remember that this was a column. The paragraph supplies the vertical
  // anchor, but its left margin is not part of the cell padding.
  const cellColumnLeft =
    object.kind === 'pictures' &&
    alignments[1] === 0 &&
    object.source.geometry?.width_relative === 4;
  return { ...object, source: { ...object.source, position, cellColumnLeft } };
}

function layoutAround(sourceContent, selected, measure, maxRows, options) {
  // What stands on a line of another object's text goes with that text.
  const inside = new Set(
    selected.flatMap(({ section, texts = [] }) =>
      texts.flatMap((shape) =>
        sourceContent.paragraphs
          .filter(
            (row) => row.section === section && row.drawingText?.drawingNode === shape.drawingNode,
          )
          .map((row) => `${section}:${row.paragraph}`),
      ),
    ),
  );
  const measuredObjects = selected
    .filter(({ section, paragraph }) => !inside.has(`${section}:${paragraph}`))
    .map((object) => withCaptionRoom(sourceContent, inCellColumn(object), measure, maxRows));
  const { content, objects } = containPictureCaptions(sourceContent, measuredObjects);
  const inline = objects.filter(inlineItem),
    floating = objects.filter((object) => !inlineItem(object));
  const body = {
    ...withoutObjects(content, objects),
    // 뺀 개체의 자리 글자도 주인이 있어야 표가 든 문단을 배치할 수 있습니다.
    floatingDrawingAnchors: [
      ...(content.floatingDrawingAnchors ?? []),
      ...floating
        .map(anchorOf)
        .filter(
          (b) =>
            !content.floatingDrawingAnchors?.some(
              (a) =>
                a.section === b.section &&
                a.paragraph === b.paragraph &&
                a.anchorUnit === b.anchorUnit &&
                a.node === b.node,
            ),
        ),
    ],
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
    // Number the pages after wrapping. The controlled layout removes the
    // number source before calling back with the body and its object anchors.
    const numbering = source.hwp5PageNumberSource;
    if (
      reserved.length &&
      options.pageNumbers === undefined &&
      (numbering?.page_controls?.length || numbering?.section_starts?.length) &&
      source.pageSettings?.length === 1 &&
      !source.createdTables?.length &&
      !source.paragraphFlows?.some((flow) => flow.host === 'footnote' || flow.host === 'endnote')
    )
      return layoutHwp5ControlledPages(source, bodyMeasure, maxRows, layoutAll);
    // The pages of a section begin anew, so the room is kept in each section by itself.
    if (
      reserved.length &&
      source.pageSettings?.length > 1 &&
      !source.paragraphFlows?.some((flow) => flow.host === 'endnote')
    ) {
      // Keep headers, footers and restarts at document scope. Only the body with
      // its number source removed can be paginated independently by section.
      if (source.hwp5PageNumberSource?.section_starts?.length && options.pageNumbers === undefined)
        return layoutHwp5ControlledPages(source, bodyMeasure, maxRows, (part) => layoutAll(part));
      return layoutPageSections(source, bodyMeasure, maxRows, (part, partMeasure, rows) => {
        const section = part.pageSettings[0].section_ordinal,
          own = reserved.filter((object) => object.section === section);
        const layoutPart = (flow) =>
          layoutPageContent(part, partMeasure, rows, { ...options, ...flow });
        const layout = own.length ? layoutAroundObjects(part, own, partMeasure, layoutPart) : null;
        return layout && paginated(layout) ? layout : layoutPart({});
      });
    }
    if (reserved.length) {
      const columns = layoutColumnNoteObjects(source, reserved, bodyMeasure, maxRows, options);
      if (
        columns &&
        paginated(columns) &&
        columns.placeholderReservations?.length === reserved.length
      )
        return { ...columns, columnObjectsWrapped: true };
    }
    const plain = layoutBody({}, source);
    if (!reserved.length || !paginated(plain) || plain.limited) return plain;
    const layout = layoutAroundObjects(source, reserved, bodyMeasure, (flow) =>
      Object.keys(flow).length ? layoutBody(flow, source) : plain,
    );
    if (paginated(layout)) return layout;
    // 다른 개체의 배치와 겹쳐 자리를 비울 수 없으면 본문 위에 놓습니다.
    return (
      wrapOverflowingCaptions(source, reserved, plain, bodyMeasure, maxRows, options, layoutBody) ??
      plain
    );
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
    if (!place?.rectangle) return { object, rectangle: null };
    // A deferred reservation with a destination column stayed on its sheet.
    // Otherwise the object alone crossed the page, leaving its source mark behind.
    return {
      object,
      rectangle: place.rectangle,
      pageOrdinal: place.pageOrdinal,
      ...(place.deferred === true &&
        place.flow &&
        !place.flow.column && {
          deferredFromPreviousPage: true,
        }),
    };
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
