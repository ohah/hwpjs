import { pageVisibleRectangle } from './page-visible-rectangle.mjs';
import { rowLeft } from './row-geometry.mjs';

// A table can be wider than the paper, for example after a column is added, or taller than a page
// that may not split it. The page keeps its layout, the table keeps its stored size, and the paper
// edge hides the rest. The paper box carries this rule to every check of a size.

/** Lets tables run past the paper edge on every page of this content. */
export function allowWideTables(content) {
  if (!Array.isArray(content?.pageSettings)) return content;
  return {
    ...content,
    pageSettings: content.pageSettings.map((setting) => ({ ...setting, wide_tables: true })),
  };
}

function crosses(paper, { x, y, width, height }) {
  return (
    paper?.wideTables === true &&
    (([x, width].every(Number.isFinite) &&
      (x < paper.x - 1e-8 || x + width > paper.x + paper.width + 1e-8)) ||
      ([y, height].every(Number.isFinite) && y + height > paper.y + paper.height + 1e-8))
  );
}

function hide(item, box) {
  const paper = item.referenceBoxes?.paper;
  if (item.transform !== undefined || !crosses(paper, box)) return item;
  const visible = pageVisibleRectangle(item.pageClip ?? paper, paper);
  return {
    ...item,
    pageClip: visible.rectangle ?? { x: paper.x, y: paper.y, width: 0, height: 0 },
  };
}

const beyondPaper = (box) => crosses(box.referenceBoxes?.paper, box);
const rowBox = (row) => ({ ...row, x: rowLeft(row) });

/** Whether a table runs past the paper. Then the lines beside it are cut there as well. */
const hasBoxBeyondPaper = (layout) => layout.boxes?.some(beyondPaper) ?? false;

/**
 * The sections whose lines are cut at the paper edge. A document that is laid out section by
 * section cuts only those with such a table, and one that is laid out at once cuts all of them.
 */
export function cutPaperSections(layout) {
  const cut = new Set((layout.boxes ?? []).filter(beyondPaper).map((box) => box.section));
  const everywhere =
    cut.size &&
    layout.rows.some(
      (row) =>
        row.pageClip !== undefined &&
        !cut.has(row.section) &&
        crosses(row.referenceBoxes?.paper, rowBox(row)),
    );
  if (everywhere) for (const { section } of layout.pages) cut.add(section);
  return cut;
}

/** Clips only what crosses the paper edge, so everything else stays as it was. */
export function hideBeyondPaper(layout, cut = hasBoxBeyondPaper) {
  if (layout?.state !== 'paginated' || !cut(layout)) return layout;
  const result = { ...layout };
  const project = (name, clip) => {
    if (Array.isArray(layout[name])) result[name] = layout[name].map(clip);
  };
  for (const name of ['boxes', 'repeatedTableHeaderBoxes']) project(name, (box) => hide(box, box));
  for (const name of ['rows', 'repeatedTableHeaderRows'])
    project(name, (row) => hide(row, rowBox(row)));
  project('flowPictures', (picture) => hide(picture, picture.rectangle ?? {}));
  return result;
}
