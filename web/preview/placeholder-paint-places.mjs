import { projectEllipsePage } from './ellipse-page-projection.mjs';
import { withPaint } from './ellipse-body-layout.mjs';

/** Lines and ellipses that text goes around, each at the place that is kept for it. */
function placeShapes(content, layout, known) {
  const lines = [],
    ellipses = [];
  for (const { object, rectangle, pageOrdinal } of known) {
    const { section, node } = object;
    const own = (item, itemNode) => item.section === section && itemNode === node;
    const line = content.lines?.find((item) =>
      content.format === 'hwp5'
        ? !item.groupContext && own(item, item.anchorNode)
        : own(item, item.lineNode),
    );
    if (line) lines.push({ section, node: line.lineNode, rectangle, pageOrdinal });
    const ellipse = content.ellipses?.find((item) => own(item, item.source?.node));
    if (!ellipse) continue;
    const kept = { rectangle, pageOrdinal };
    const placed = projectEllipsePage(section, ellipse.source, content.paragraphs, [], kept);
    if (placed.state === 'placed') ellipses.push(withPaint(content, ellipse, placed));
  }
  return {
    ...(lines.length && { placedLines: [...(layout.placedLines ?? []), ...lines] }),
    ...(ellipses.length && { placedEllipses: [...(layout.placedEllipses ?? []), ...ellipses] }),
  };
}

/**
 * Tells the paint layers where the objects stand that the strict layout could not place. A picture
 * or a group is drawn in the room that was kept for it, and only what no layer draws stays a box.
 */
export function placePlaceholderPaint(content, layout, places) {
  const known = places.filter((place) => place.rectangle);
  if (!known.length) return layout;
  const flowPictures = [];
  for (const { object, rectangle, pageOrdinal, deferredFromPreviousPage } of known) {
    const picture = content.pictures?.find(
      (item) => item.section === object.section && item.pictureNode === object.node,
    );
    if (picture?.geometry?.treatAsCharacter !== false) continue;
    flowPictures.push({
      section: object.section,
      pictureNode: object.node,
      pageOrdinal,
      ...(deferredFromPreviousPage && { deferredFromPreviousPage }),
      rectangle,
      flow: picture.flow,
      paragraph: picture.paragraph,
      anchorUnit: picture.anchorUnit,
    });
  }
  // A group on a line of the text finds its place through that line instead.
  const groups = known.filter(
    ({ object }) =>
      object.source?.geometry?.treat_as_character !== true &&
      content.containers?.some(
        (item) => item.section === object.section && item.containerNode === object.node,
      ),
  );
  const shapes = placeShapes(content, layout, known);
  if (!flowPictures.length && !groups.length) return { ...layout, ...shapes };
  const rows = [...layout.rows];
  for (const { object, pageOrdinal } of groups) {
    const index = rows.findIndex(
      (row) =>
        row.kind === 'text' &&
        row.section === object.section &&
        row.paragraph === object.paragraph &&
        row.startUnit <= object.anchorUnit &&
        object.anchorUnit < row.endUnit &&
        row.pageOrdinal === pageOrdinal,
    );
    if (index < 0) continue;
    const row = rows[index];
    rows[index] = { ...row, reservedGroupRoots: [...(row.reservedGroupRoots ?? []), object.node] };
  }
  return {
    ...layout,
    ...shapes,
    rows,
    ...(flowPictures.length && {
      flowPictures: [...(layout.flowPictures ?? []), ...flowPictures],
      spatialRows: true,
    }),
  };
}
