import {
  seamAbove,
  seamBelow,
  seamEnd,
  seamInside,
  seamLimit,
  wholeRowStart,
} from './table-cut-seams.mjs';

// Rows that lie next to each other are added up in different orders.
const TOUCH = 1e-9;

// Plan vertical CELL fragments without cutting through any measured text row.
// Coordinates are table-local; placement and repeated headers remain separate.
export function planCellPageCuts(
  height,
  textBands,
  capacity,
  {
    maxPages = 2000,
    firstCapacity = capacity,
    mandatoryCuts = [],
    pageCapacities,
    fragmentCapacity,
    seams,
    firstEnd,
  } = {},
) {
  const unavailable = (error) => ({ state: 'unavailable', error });
  if (
    ![height, capacity].every((value) => Number.isFinite(value) && value > 0) ||
    !Array.isArray(textBands) ||
    !Number.isSafeInteger(maxPages) ||
    maxPages < 1
  )
    return unavailable('InvalidTableCellCuts');
  if (!Number.isFinite(firstCapacity) || firstCapacity < 0 || firstCapacity > capacity)
    return unavailable('InvalidTableCellCuts');
  if (fragmentCapacity !== undefined && typeof fragmentCapacity !== 'function')
    return unavailable('InvalidTablePageCapacities');
  const variable = pageCapacities !== undefined || fragmentCapacity !== undefined;
  if (
    pageCapacities !== undefined &&
    (!Array.isArray(pageCapacities) ||
      !pageCapacities.length ||
      pageCapacities.length > maxPages ||
      Array.from(pageCapacities).some(
        (value) => !Number.isFinite(value) || value < 0 || value > capacity,
      ))
  )
    return unavailable('InvalidTablePageCapacities');
  const maximum =
    pageCapacities === undefined
      ? capacity
      : pageCapacities.reduce(
          (max, value, index) =>
            Math.max(max, index === 0 ? Math.min(value, firstCapacity) : value),
          0,
        );
  if (!Array.isArray(mandatoryCuts)) return unavailable('InvalidTableCellPageBreak');
  const required = new Set();
  for (const cut of mandatoryCuts) {
    if (!Number.isFinite(cut) || cut < 0 || cut >= height)
      return unavailable('InvalidTableCellPageBreak');
    required.add(cut);
    if (required.size > maxPages) return unavailable('TableCellPageLimit');
  }
  const cuts = [...required].sort((a, b) => a - b);
  const bands = [];
  for (const band of textBands) {
    if (
      !band ||
      ![band.start, band.end].every(Number.isFinite) ||
      band.start < 0 ||
      band.end <= band.start ||
      band.start >= height ||
      band.end > height + TOUCH
    )
      return unavailable('InvalidTableCellCuts');
    // A table inside the cell that no page can hold is cut between its own lines.
    const end = Math.min(height, band.end);
    if (band.divisible && end - band.start > maximum) continue;
    if (end - band.start > maximum)
      return {
        ...unavailable('TableCellLineTooTall'),
        cellBandStart: band.start,
        cellBandEnd: band.end,
        cellCapacity: maximum,
      };
    bands.push({ start: band.start, end, inkEnd: band.inkEnd });
  }
  bands.sort((a, b) => a.start - b.start || a.end - b.end);
  // Overlapping lines in different cells form one indivisible interval.
  const intervals = [];
  for (const band of bands) {
    const last = intervals.at(-1);
    if (last && band.start < last.end - TOUCH) {
      last.end = Math.max(last.end, band.end);
      last.overlap = true;
    } else intervals.push(band);
  }
  if (pageCapacities !== undefined)
    for (const band of intervals) {
      if (band.end - band.start > maximum)
        return {
          ...unavailable('TableCellLineTooTall'),
          cellBandStart: band.start,
          cellBandEnd: band.end,
          cellCapacity: maximum,
        };
    }
  let cutBand = 0;
  for (const cut of cuts) {
    while (cutBand < intervals.length && intervals[cutBand].end <= cut) cutBand++;
    if (intervals[cutBand]?.start < cut && cut < intervals[cutBand].end)
      return {
        ...unavailable('TableCellPageBreakIntersectsContent'),
        cellCut: cut,
        cellBandStart: intervals[cutBand].start,
        cellBandEnd: intervals[cutBand].end,
        cellCapacity: capacity,
      };
  }
  const fragments = [];
  // A tall single row has no alternative row boundary. In a fixed grid
  // measured without merged text, staggered lines in neighbouring cells
  // can also be settled independently before restoring the merged cells.
  const splitCells =
    !variable &&
    !cuts.length &&
    (seams?.fixedRowsApart === true ||
      (seams?.edges.length === 2 && seams.edges[1] - seams.edges[0] > capacity));
  let overlapCut;
  const containingBand = (point) => {
    let low = 0,
      high = intervals.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (intervals[middle].end <= point) low = middle + 1;
      else high = middle;
    }
    const band = intervals[low];
    return band && band.start < point - TOUCH && point < band.end - TOUCH ? band : null;
  };
  // In an automatic body table the visible part of the line must clear the
  // outer margins. Its trailing space can use the rest of the column, but
  // must not shift the first line on the next page.
  const bodyEnd = (limit) => {
    const edge = seamEnd(seams, limit);
    const margins = seams.outer.lineMargins;
    if (!margins) return edge;
    const line = containingBand(edge - margins);
    if (!line || line.overlap || !Number.isFinite(line.inkEnd)) return edge;
    if (line.inkEnd > edge - margins + TOUCH) return line.start;
    return line.end > edge && line.end <= edge + seams.room + TOUCH ? line.end : edge;
  };
  let start = 0,
    interval = 0,
    nextCut = 0,
    firstPageSkipped = cuts[0] === 0 && firstCapacity < capacity;
  let pageIndex = Number(firstPageSkipped),
    blank = null;
  const pageOffsets = [];
  while (start < height) {
    if ((variable ? pageIndex : fragments.length + Number(firstPageSkipped)) >= maxPages)
      return unavailable('TableCellPageLimit');
    if (pageCapacities !== undefined && pageIndex >= pageCapacities.length)
      return unavailable('IncompleteTablePageCapacities');
    let available = pageCapacities === undefined ? capacity : pageCapacities[pageIndex];
    if (variable ? pageIndex === 0 : fragments.length === 0 && !firstPageSkipped)
      available = Math.min(available, firstCapacity);
    const whole = available,
      above = seams ? seamAbove(seams, start) : null;
    let open, limit;
    if (above && start === blank) above.inner = 0;
    if (above) available = Math.max(0, available - above.outer - above.inner);
    while (nextCut < cuts.length && cuts[nextCut] <= start) nextCut++;
    let end = Math.min(height, start + available, cuts[nextCut] ?? height);
    while (interval < intervals.length && intervals[interval].end <= end) interval++;
    const crossing = intervals[interval];
    if (crossing && crossing.start < end && crossing.end > end + TOUCH) end = crossing.start;
    if (seams && end < height) {
      const told = firstEnd !== undefined && !fragments.length && !firstPageSkipped;
      limit = told ? firstEnd : seamLimit(seams, start + available);
      // Without text below, a row has no margins of its own where it goes on.
      if (told && !intervals.some((band) => band.end > firstEnd)) blank = firstEnd;
      const before = Math.min(
          told ? (blank ?? seamInside(seams, firstEnd)) : Math.min(end, bodyEnd(start + available)),
          cuts[nextCut] ?? height,
        ),
        settled = containingBand(before)?.start ?? before,
        edge = wholeRowStart(seams, start, settled);
      end = Math.max(start, containingBand(edge) ? settled : edge);
      // Staggered first lines can make the whole row look indivisible.
      // Keep the row edge until placing the cells independently succeeds.
      const firstLines =
        splitCells &&
        seams.fixedRowsApart &&
        !told &&
        crossing?.overlap &&
        settled === crossing.start &&
        end === edge &&
        edge < settled &&
        seams.paragraphEdges?.has(edge);
      if (
        end > start &&
        (end >= settled || firstLines) &&
        before !== cuts[nextCut] &&
        fragmentCapacity === undefined
      ) {
        open = before;
        // Keep the common safe boundary while each cell tries to use the space
        // inside the margins. Overlapping lines can span much of the page.
        if (firstLines || (splitCells && !told && crossing?.overlap && end === crossing.start)) {
          open = Math.max(before, seamEnd(seams, start + available));
          if (open > end + TOUCH && containingBand(open)) overlapCut ??= open;
        }
      }
      interval = 0;
    }
    if (fragmentCapacity !== undefined) {
      // Capacity may decrease when a whole reference band enters the fragment.
      // Test exclusion boundaries as well as the upper bound: shrink-only
      // iteration would retain reservations for notes moved to the next page.
      const upper = end;
      let best = start;
      const probes = [
        upper,
        ...intervals.filter((b) => b.start > start && b.start < upper).map((b) => b.start),
      ];
      for (const probe of probes) {
        const reduced = fragmentCapacity({ start, end: probe, pageIndex, available });
        if (!Number.isFinite(reduced) || reduced < 0 || reduced > available)
          return unavailable('InvalidTablePageCapacities');
        // A cell reference lowers the boundary after the first seam calculation.
        // Leave the repeated margins above the notes even when the full table
        // would have fitted on this page without them.
        const boundary = start + reduced;
        const limitWithNotes =
          seams && reduced < available && boundary < height ? seamEnd(seams, boundary) : boundary;
        let candidate = Math.min(probe, limitWithNotes);
        const band = containingBand(candidate);
        if (band) candidate = band.start;
        if (candidate <= best) continue;
        const final = fragmentCapacity({ start, end: candidate, pageIndex, available });
        if (!Number.isFinite(final) || final < 0 || final > available)
          return unavailable('InvalidTablePageCapacities');
        if (candidate - start <= final) best = candidate;
      }
      end = best;
      // The ordinary forward cursor may have passed bands excluded above.
      interval = 0;
    }
    if (end <= start && above && whole > available) {
      // Nothing fits below the margins that are repeated.
      const rest = Math.min(height, start + whole, cuts[nextCut] ?? height);
      end = containingBand(rest)?.start ?? rest;
      if (end > start) above.outer = above.inner = 0;
    }
    if (end <= start) {
      if (variable) {
        pageIndex++;
        continue;
      }
      if (fragments.length === 0 && !firstPageSkipped && firstCapacity < capacity) {
        firstPageSkipped = true;
        continue;
      }
      // Resolve an earlier overlap before pushing a line at a provisional
      // page end. That later page can disappear once the cells split separately.
      return {
        ...unavailable('TableCellLineTooTall'),
        stuckEnd: start + available,
        ...(overlapCut !== undefined && { overlapCut }),
      };
    }
    fragments.push({
      start,
      end,
      height: end - start,
      ...(above ? { above, below: end === blank ? 0 : seamBelow(seams, end) } : {}),
      ...(open !== undefined ? { open } : {}),
      ...(limit !== undefined ? { limit } : {}),
    });
    if (variable) pageOffsets.push(pageIndex++);
    start = end;
  }
  return {
    state: 'planned',
    fragments,
    ...(variable
      ? { pageOffsets, pageCount: pageIndex }
      : firstPageSkipped
        ? { firstPageSkipped: true }
        : {}),
    ...(cuts.length ? { mandatoryCuts: cuts } : {}),
  };
}
