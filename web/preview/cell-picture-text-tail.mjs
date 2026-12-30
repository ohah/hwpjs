import { nestedFloatingCellCutScenes } from './nested-floating-cell-cut-scenes.mjs';
import { tableCellRowInk } from './table-cell-band.mjs';

const EPSILON = 1e-6;

function above(box, cut) {
  return (
    Number.isFinite(box?.y) &&
    Number.isFinite(box?.height) &&
    box.height > 0 &&
    box.y + box.height <= cut
  );
}

// A picture uses cell coordinates even after its paragraph is far above the
// cut. Only give up the remaining line spacing if no picture has to move.
export function canTrimAfterPictures(parent, flow, insets, cut, start) {
  if (
    !flow.flowPictures?.length ||
    flow.columns ||
    flow.limited ||
    !Number.isFinite(cut) ||
    !Number.isFinite(start) ||
    start <= cut + EPSILON ||
    [
      'cellPageBreaks',
      'floatingDrawings',
      'nestedPictures',
      'inlineCaptions',
      'carriedCaptions',
      'columnEvidence',
    ].some((key) => flow[key]?.length)
  )
    return false;
  if (flow.boxes?.some((box) => !above(box, cut) && !(box.y >= start))) return false;
  const hosts = new Map();
  for (const p of flow.flowPictures) {
    if (
      !above(p.rectangle, cut) ||
      (p.flowRectangle && !above(p.flowRectangle, cut)) ||
      (p.captionRectangle && !above(p.captionRectangle, cut)) ||
      p.captionRows?.some((row) => !above(row, cut))
    )
      return false;
    if (
      p.section !== parent.section ||
      p.cell?.tableNode !== parent.tableNode ||
      p.cell?.listNode !== parent.listNode ||
      !Number.isSafeInteger(p.paragraph)
    )
      return false;
    hosts.set(p.paragraph, false);
  }
  for (const row of flow.rows) {
    if (row.kind !== 'text' || row.section !== parent.section || !hosts.has(row.paragraph))
      continue;
    if (!above(row, cut)) return false;
    hosts.set(row.paragraph, true);
  }
  if ([...hosts.values()].includes(false)) return false;
  if (
    !flow.rows.some(
      (row) =>
        row.kind === 'text' &&
        row.y + tableCellRowInk(row) <= cut &&
        Math.abs(row.y + row.height - start) <= EPSILON,
    )
  )
    return false;
  if (flow.floatingTables?.length) {
    // A nested block follows its host paragraph when the next cut is planned.
    const result = nestedFloatingCellCutScenes(parent, flow, insets);
    if (
      result.state !== 'prepared' ||
      result.scenes.some(
        (scene) =>
          scene.entry.table.sourceGeometry.text_wrap !== 1 ||
          !(scene.end <= cut || scene.start >= start),
      )
    )
      return false;
  }
  return true;
}
