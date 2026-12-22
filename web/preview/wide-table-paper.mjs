import { pageVisibleRectangle } from './page-visible-rectangle.mjs';
import { rowLeft } from './row-geometry.mjs';

// A table can be wider than the paper, for example after a column is added. The
// page keeps its layout, the table keeps its stored size, and the paper edge
// hides the rest. The paper box carries this rule to every width check.

/** Lets tables run past the paper edge on every page of this content. */
export function allowWideTables(content) {
  if (!Array.isArray(content?.pageSettings)) return content;
  return {
    ...content,
    pageSettings: content.pageSettings.map((setting) => ({ ...setting, wide_tables: true })),
  };
}

function crosses(paper, x, width) {
  return (
    paper?.wideTables === true &&
    [x, width].every(Number.isFinite) &&
    (x < paper.x - 1e-8 || x + width > paper.x + paper.width + 1e-8)
  );
}

function hide(item, x, width) {
  const paper = item.referenceBoxes?.paper;
  if (item.transform !== undefined || !crosses(paper, x, width)) return item;
  const visible = pageVisibleRectangle(item.pageClip ?? paper, paper);
  return {
    ...item,
    pageClip: visible.rectangle ?? { x: paper.x, y: paper.y, width: 0, height: 0 },
  };
}

/** Clips only what crosses the paper edge, so everything else stays as it was. */
export function hideBeyondPaper(layout) {
  if (
    layout?.state !== 'paginated' ||
    !layout.boxes?.some((box) => crosses(box.referenceBoxes?.paper, box.x, box.width))
  )
    return layout;
  const result = { ...layout };
  const project = (name, clip) => {
    if (Array.isArray(layout[name])) result[name] = layout[name].map(clip);
  };
  for (const name of ['boxes', 'repeatedTableHeaderBoxes'])
    project(name, (box) => hide(box, box.x, box.width));
  for (const name of ['rows', 'repeatedTableHeaderRows'])
    project(name, (row) => hide(row, rowLeft(row), row.width));
  project('flowPictures', (picture) =>
    hide(picture, picture.rectangle?.x, picture.rectangle?.width),
  );
  return result;
}
