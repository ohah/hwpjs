import { currentParagraphSpacing } from './paragraph-spacing-source.mjs';

const owner = ({ section, paragraph, hostParagraph }) => `${section}:${hostParagraph ?? paragraph}`;

// Only a closed, unrotated paper-sized rectangle. The source wrap must be
// checked before its paint layer is chosen: a real background takes no room.
function frame(polygon) {
  const s = polygon.source,
    g = s?.geometry,
    points = s?.rendering_polygon;
  if (
    !s?.paperFormWrap ||
    !s.polygon_closed ||
    s.curved ||
    s.group_context != null ||
    g?.treat_as_character !== false ||
    g.width_relative !== 4 ||
    g.height_relative !== 2 ||
    s.position?.relations?.length !== 4 ||
    !s.position.relations.every((v) => v === 0) ||
    !s.position.flags?.[1] ||
    !s.position.flags[2] ||
    s.flow?.text_flow !== 0 ||
    s.flow?.outside_margins?.length !== 4 ||
    !s.flow.outside_margins.every((v) => v === 0) ||
    !points?.length ||
    ![g.width, g.height, g.horizontal_offset, g.vertical_offset].every(Number.isSafeInteger)
  )
    return false;
  const corners = new Set();
  for (const [index, [x, y]] of points.entries()) {
    const [x0, y0] = points.at(index - 1);
    if ((x !== 0 && x !== g.width) || (y !== 0 && y !== g.height) || (x !== x0 && y !== y0))
      return false;
    corners.add(`${x}:${y}`);
  }
  return corners.size === 4;
}

function breakInColumns(flows, marks, paragraphs, heights, space) {
  let used = 0,
    balanced = 0,
    line,
    split = null;
  for (let i = 0; i < flows.length;) {
    const start = flows[i++];
    const declaration = paragraphs.get(owner(start));
    const spacing = currentParagraphSpacing(declaration?.paragraphShape);
    if (!['', '\ufffc'].includes(declaration?.text) || spacing?.kind !== 1 || spacing.value !== 0)
      return null;
    const columns = start.column_declaration,
      count = columns?.count;
    if (
      !start.column_break ||
      start.column_changes?.length !== 1 ||
      start.column_changes[0].unit !== 0 ||
      !Number.isInteger(count) ||
      count < 2 ||
      columns.same_size !== false ||
      columns.direction !== 'left' ||
      columns.sizes?.length !== count ||
      !columns.sizes.every((s) => s.width > 0 && s.gap === 0)
    )
      return null;
    let hosts = 0;
    while (i < flows.length && !flows[i].column_break) {
      const f = flows[i++],
        p = paragraphs.get(owner(f));
      if (
        !marks.has(owner(f)) ||
        p?.text !== '\ufffc' ||
        !p.characterRanges?.length ||
        f.column_changes?.length ||
        f.column_declaration?.count !== count
      )
        return null;
      const spacing = currentParagraphSpacing(p.paragraphShape);
      if (spacing?.kind !== 0 || spacing.value !== 100) return null;
      for (const run of p.characterRanges) {
        const height = heights.get(run.charShapeId);
        if (!Number.isSafeInteger(height) || height <= 0 || (line !== undefined && line !== height))
          return null;
        line = height;
      }
      hosts++;
    }
    if (!hosts) return null;
    // Estimate the balanced height of the declaration and its anchor lines.
    // A subsequent column break also needs a line at the start of the new area.
    const need = (Math.ceil((hosts + 1) / count) + (used ? 1 : 0)) * line;
    if (!used && need > space) return null;
    // With no further column declaration the trailing labels can continue
    // down one column. Also check those lines against the minimum height of
    // all preceding balanced areas, leaving room for the column break.
    const tail = used && i === flows.length ? balanced + (hosts + 1) * line : 0;
    if (Math.max(used + need, tail) > space) split ??= start;
    balanced += Math.ceil(hosts / count) * line;
    used += need;
  }
  return split;
}

/** A paper form may have a narrow strip for ordinary text beside the frame.
 * The fixed-width columns of its labels have to begin below that frame.
 * Change only the body layout copy, leaving the saved column breaks intact.
 */
export function paperFormColumnBreak(content, body) {
  const frames = content.polygons?.filter((p) => {
    if (!frame(p)) return false;
    const page = content.pageSettings?.find((s) => s.section_ordinal === p.section);
    const g = p.source.geometry;
    return page && g.height >= page.height / 2 && g.width >= page.width / 2;
  });
  if (frames?.length !== 1) return null;
  const [box] = frames,
    g = box.source.geometry;
  const page = content.pageSettings?.find((s) => s.section_ordinal === box.section);
  const flows = body.paragraphFlows.filter((f) => f.section === box.section && f.host === 'body');
  const at = flows.findIndex((f) => f.paragraph === box.hostParagraph);
  if (!page || at < 0) return null;
  const stop = flows.findIndex((f, i) => i > at && f.page_break);
  const part = flows.slice(at, stop < 0 ? undefined : stop);
  const margin = flows[at - 1]?.pageBreakMargin ?? page.margin;
  const space = page.height - margin?.bottom - g.vertical_offset - g.height;
  const left = g.horizontal_offset - margin?.left,
    right = page.width - margin?.right - g.horizontal_offset - g.width;
  if (
    ![space, left, right].every(Number.isSafeInteger) ||
    space <= 0 ||
    left < 0 ||
    right < 0 ||
    !Number.isSafeInteger(margin?.top) ||
    g.vertical_offset < margin.top
  )
    return null;
  const start = part.findIndex((f) => f.column_break && f.column_declaration?.count > 1);
  if (start < 1) return null;
  const widths = part[start].column_declaration.sizes;
  if (!(widths?.[0]?.width > Math.max(left, right))) return null;
  const marks = new Set(
    content.drawings
      .filter(
        (d) =>
          d.source?.text &&
          d.source.geometry?.treat_as_character === false &&
          d.source.position?.relations?.every((v) => v === 0),
      )
      .map(owner),
  );
  const split = breakInColumns(
    part.slice(start),
    marks,
    new Map(body.paragraphs.map((p) => [owner(p), p])),
    new Map((content.characterShapes ?? []).map((s) => [s.id, s.height])),
    space,
  );
  return split
    ? body.paragraphFlows.map((f) =>
        f === split ? { ...f, page_break: true, column_break: false } : f,
      )
    : null;
}
