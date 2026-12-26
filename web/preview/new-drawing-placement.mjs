import { hwpUnitPixels } from './hwp-units.mjs';

const unitsPerPixel = 1 / hwpUnitPixels(1);
/** 30 by 20 mm. A press without a drag makes a drawing of this size. */
export const NEW_DRAWING_SIZE = Object.freeze({ width: 8504, height: 5669 });
// A shaky press moves a little without meaning to draw.
const dragStart = 4;
/** What the round corners of a new rectangle take of its shorter side, in percent. */
export const NEW_DRAWING_CORNER = 20;
const isLine = (kind) => kind === 'line' || kind === 'arrow';

/** The kind that a chosen shape has in the document, and what sets it apart from that kind. */
export function newDrawingShape(kind) {
  if (kind === 'arrow') return { kind: 'line', box: { arrow: 'end' } };
  if (kind === 'corners') return { kind: 'polygon', box: {} };
  if (kind === 'rounded-rectangle')
    return { kind: 'rectangle', box: { corner: NEW_DRAWING_CORNER } };
  return { kind, box: {} };
}
// A line this close to level or upright is meant to be so.
const straight = 3;

const inside = (box, x, y) =>
  x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

/** The page whose paper holds this document point. */
export function pageAtPoint(layout, x, y) {
  if (layout?.state !== 'paginated') return null;
  return layout.pages?.find((page) => page.paper && inside(page.paper, x, y)) ?? null;
}

/**
 * Two document points as a box in document pixels, kept on the paper.
 * With `even`, sides are equal and a line is level, upright or diagonal.
 */
export function drawnRectangle(kind, paper, start, end, even = false) {
  let dx = end.x - start.x,
    dy = end.y - start.y;
  if (even) {
    const length = Math.max(Math.abs(dx), Math.abs(dy));
    if (isLine(kind) && Math.abs(dy) * 2 < Math.abs(dx)) dy = 0;
    else if (isLine(kind) && Math.abs(dx) * 2 < Math.abs(dy)) dx = 0;
    else {
      dx = dx < 0 ? -length : length;
      dy = dy < 0 ? -length : length;
    }
  }
  const x = clamp(start.x + dx, paper.x, paper.x + paper.width),
    y = clamp(start.y + dy, paper.y, paper.y + paper.height);
  if (isLine(kind) && !even) {
    if (Math.abs(dy) < straight && Math.abs(dx) > dragStart)
      return drawnRectangle(kind, paper, start, { x: end.x, y: start.y }, true);
    if (Math.abs(dx) < straight && Math.abs(dy) > dragStart)
      return drawnRectangle(kind, paper, start, { x: start.x, y: end.y }, true);
  }
  return {
    x: Math.min(start.x, x),
    y: Math.min(start.y, y),
    width: Math.abs(x - start.x),
    height: Math.abs(y - start.y),
    // From the lower left to the upper right, whichever end came first.
    rising: isLine(kind) && (x - start.x) * (y - start.y) < 0,
    // A line starts at its left end, or else at the top, and this one was drawn towards there.
    reversed: x < start.x || (x === start.x && y < start.y),
    // An arc goes around the point where the drag began.
    quadrant: `${y < start.y ? 'top' : 'bottom'}-${x < start.x ? 'left' : 'right'}`,
  };
}

// A line drawn by hand shakes less than this, in document pixels.
const steady = 0.75;
// Ends this close together were meant to meet.
const closing = 8;
const maxPoints = 1024;

/** The points of a line that it cannot do without. */
function simplified(points, tolerance) {
  const kept = new Set([0, points.length - 1]);
  const spans = [[0, points.length - 1]];
  while (spans.length) {
    const [first, last] = spans.pop();
    const from = points[first],
      dx = points[last].x - from.x,
      dy = points[last].y - from.y,
      length = Math.hypot(dx, dy);
    let far = 0,
      split = -1;
    for (let index = first + 1; index < last; index++) {
      const { x, y } = points[index];
      const distance = length
        ? Math.abs((x - from.x) * dy - (y - from.y) * dx) / length
        : Math.hypot(x - from.x, y - from.y);
      if (distance > far) [far, split] = [distance, index];
    }
    if (far <= tolerance) continue;
    kept.add(split);
    spans.push([first, split], [split, last]);
  }
  return points.filter((_, index) => kept.has(index));
}

/**
 * The polygon of a line drawn by hand through these document points, kept on the paper. Null for a
 * press without a drag. Ends that nearly meet are joined. With `exact` every point was meant, so all
 * of them stay.
 */
export function drawnPolygon(paper, trail, { exact = false } = {}) {
  const kept = trail.map(({ x, y }) => ({
    x: clamp(x, paper.x, paper.x + paper.width),
    y: clamp(y, paper.y, paper.y + paper.height),
  }));
  const reach = (from) => Math.max(...kept.map(({ x, y }) => Math.hypot(x - from.x, y - from.y)));
  if (!kept.length || reach(kept[0]) < dragStart) return null;
  const end = kept.at(-1);
  if (reach(kept[0]) > closing * 2 && Math.hypot(end.x - kept[0].x, end.y - kept[0].y) <= closing)
    kept.push({ ...kept[0] });
  let line = exact ? kept : simplified(kept, steady);
  for (let tolerance = steady * 2; line.length > maxPoints; tolerance *= 2)
    line = simplified(kept, tolerance);
  // A polygon has three points, also when it is straight.
  if (line.length === 2)
    line.splice(1, 0, { x: (line[0].x + line[1].x) / 2, y: (line[0].y + line[1].y) / 2 });
  const least = (axis) => Math.min(...line.map((point) => point[axis]));
  const corner = { x: least('x'), y: least('y') };
  const units = (value) => Math.round(value * unitsPerPixel);
  const points = line.map(({ x, y }) => [units(x - corner.x), units(y - corner.y)]);
  // A level or upright line keeps a side of its own.
  for (const axis of [0, 1]) if (points.every((point) => point[axis] === 0)) points[1][axis] = 1;
  const most = (axis) => Math.max(...points.map((point) => point[axis]));
  return {
    width: most(0),
    height: most(1),
    x: units(corner.x - paper.x),
    y: units(corner.y - paper.y),
    points,
  };
}

/** HWPUNIT box of a new drawing, measured from the paper corner. */
export function newDrawingBox(kind, paper, rectangle) {
  const units = (value) => Math.round(value * unitsPerPixel);
  const pressed = Math.max(rectangle.width, rectangle.height) < dragStart;
  const flat = !isLine(kind) && Math.min(rectangle.width, rectangle.height) < 1;
  const size =
    pressed || flat
      ? NEW_DRAWING_SIZE
      : { width: units(rectangle.width), height: units(rectangle.height) };
  const place = (start, corner, length, limit) =>
    Math.max(0, Math.min(units(start - corner), units(limit) - length));
  return {
    ...size,
    x: place(rectangle.x, paper.x, size.width, paper.width),
    y: place(rectangle.y, paper.y, size.height, paper.height),
    ...(isLine(kind) && !pressed && rectangle.rising && { rising: true }),
    ...newDrawingShape(kind).box,
    ...(kind === 'arrow' && !pressed && rectangle.reversed && { arrow: 'start' }),
    ...(kind === 'arc' && { quadrant: rectangle.quadrant }),
  };
}

const holdsDrawing = (row) =>
  row?.editable === true &&
  row.clipped !== true &&
  !row.tableCell &&
  !row.createdCell &&
  !row.drawingText &&
  !row.drawingCaption &&
  row.selectionOwner === `section:${row.section}:body`;

/**
 * Where a drawing on this page is attached: the nearest body paragraph, by the
 * first of its lines on the page. A page inside one table uses the table's paragraph.
 */
export function drawingAnchor(content, layout, page, y) {
  const key = (section, paragraph) => `${section}:${paragraph}`;
  const paragraphs = new Map(
    (content?.paragraphs ?? []).map((row) => [key(row.section, row.paragraph), row]),
  );
  const tables = new Map(
    (content?.tables ?? []).map((table) => [key(table.section, table.tableNode), table]),
  );
  const seen = new Set();
  let best = null;
  for (const row of layout.rows ?? []) {
    if (row.pageOrdinal !== page.ordinal || row.pageArea || !Number.isInteger(row.paragraph))
      continue;
    let source = paragraphs.get(key(row.section, row.paragraph));
    let unit = row.startUnit ?? 0;
    for (let depth = 0; source?.tableCell && depth < 32; depth++) {
      const table = tables.get(key(source.section, source.tableCell.tableNode));
      source = table && paragraphs.get(key(table.section, table.hostParagraph));
      unit = 0;
    }
    if (!holdsDrawing(source)) continue;
    const place = key(source.section, source.paragraph);
    if (seen.has(place)) continue;
    seen.add(place);
    const distance = Math.max(row.y - y, y - (row.y + row.height), 0);
    if (!best || distance < best.distance)
      best = { distance, section: source.section, paragraph: source.paragraph, unit };
  }
  return best && { section: best.section, paragraph: best.paragraph, unit: best.unit };
}

/** The page with the caret, else page `fallback`. */
function pageWithCaret(layout, caret, fallback) {
  const row =
    caret &&
    layout.rows?.find(
      (row) =>
        row.section === caret.section &&
        row.paragraph === caret.paragraph &&
        row.startUnit <= caret.startUnit &&
        row.endUnit >= caret.startUnit,
    );
  return { row, page: layout.pages?.[row?.pageOrdinal ?? fallback] };
}

/**
 * Where a control about one page is attached: a body paragraph that begins on the page with the
 * caret, else on page `fallback`. The caret's own paragraph comes first, then the first one with
 * a line of its own, then one that holds a table. Null when no paragraph begins there.
 */
export function pageOpening(content, layout, caret, fallback) {
  if (layout?.state !== 'paginated') return null;
  const { page } = pageWithCaret(layout, caret, fallback);
  if (!page) return null;
  const key = (section, paragraph) => `${section}:${paragraph}`;
  const first = new Map();
  for (const row of layout.rows ?? []) {
    if (row.kind !== 'text' || row.pageArea) continue;
    const id = key(row.section, row.paragraph);
    first.set(id, Math.min(first.get(id) ?? Infinity, row.pageOrdinal));
  }
  let host = null;
  let line = null;
  for (const [index, source] of (content?.paragraphs ?? []).entries()) {
    if (!holdsDrawing(source)) continue;
    const { section, paragraph } = source;
    const own = first.get(key(section, paragraph));
    if (own === page.ordinal) {
      if (section === caret?.section && paragraph === caret.paragraph)
        return { section, paragraph, unit: caret.startUnit };
      line ??= { section, paragraph, unit: 0 };
    } else if (own === undefined && !host) {
      const next = content.paragraphs[index + 1];
      if (next && first.get(key(next.section, next.paragraph)) === page.ordinal)
        host = { section, paragraph, unit: 0 };
    }
  }
  return line ?? host;
}

/** The middle of a drawing on its page, or a point of the line that is all of it, in document pixels. */
export function drawingCenter(page, box) {
  let [x, y] = [box.width / 2, box.height / 2];
  if (box.quadrant) {
    const [down, right] = [box.quadrant.startsWith('bottom'), box.quadrant.endsWith('right')];
    x = box.width * (right ? Math.SQRT1_2 : 1 - Math.SQRT1_2);
    y = box.height * (down ? Math.SQRT1_2 : 1 - Math.SQRT1_2);
  } else if (box.points) {
    // A curve is sure to go through its points only.
    [x, y] = box.points[Math.floor(box.points.length / 2)];
  }
  return {
    x: page.paper.x + (box.x + x) / unitsPerPixel,
    y: page.paper.y + (box.y + y) / unitsPerPixel,
  };
}

/** 'both', 'even' or 'odd', or null when the file does not tell. */
function shownPages(content, { section, paragraph }) {
  const here = (row) => row.section === section && row.paragraph === paragraph;
  if (content?.format !== 'hwp5')
    return content?.paragraphFlows?.find(here)?.page_area?.apply ?? null;
  const flow = content.currentParagraphFlows?.find(here);
  const source = content.pageAreaSources?.find(
    (row) => row.section === section && row.list_node === flow?.list_node,
  );
  return ['both', 'even', 'odd'][source?.control_attributes & 3] ?? null;
}

/**
 * The header or footer of the page with the caret, else of page `fallback`.
 * Its area is as wide as the body and as high as its page margin.
 * `shown` is its first paragraph when the page has one already, with the pages that
 * show it. `anchor` is the body place of a new control: the caret, or the page's text.
 */
export function pageAreaPlace(content, layout, caret, fallback, kind) {
  if (layout?.state !== 'paginated') return null;
  const rows = layout.rows ?? [];
  const { row: caretRow, page } = pageWithCaret(layout, caret, fallback);
  if (!page) return null;
  // Every page is in the only section unless it names another one.
  const section = page.section ?? caret?.section;
  const only = (rows, at) =>
    rows?.length === 1 ? rows[0] : rows?.find((row) => at(row) === section);
  const margin =
    content?.format === 'hwp5'
      ? only(content.pageSources, (row) => row.section)
      : only(content?.pageSettings, (row) => row.section_ordinal)?.margin;
  const area = {
    width: Math.round(page.page.width * unitsPerPixel),
    height: margin?.[kind],
  };
  if (!(area.width > 0) || !(area.height > 0)) return null;
  const shown = rows.find(
    (row) =>
      row.pageOrdinal === page.ordinal &&
      row.pageArea === kind &&
      row.editable === true &&
      Number.isInteger(row.paragraph),
  );
  const source = (content?.paragraphs ?? []).find(
    (row) => caretRow && row.section === caret.section && row.paragraph === caret.paragraph,
  );
  return {
    area,
    side: (page.number ?? page.ordinal + 1) % 2 ? 'odd' : 'even',
    shown: shown
      ? {
          section: shown.section,
          paragraph: shown.paragraph,
          pages: shownPages(content, shown),
        }
      : null,
    anchor: holdsDrawing(source)
      ? { section: caret.section, paragraph: caret.paragraph, unit: caret.startUnit }
      : drawingAnchor(content, layout, page, page.page.y),
  };
}
