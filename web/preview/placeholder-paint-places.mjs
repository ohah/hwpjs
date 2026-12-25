/**
 * Tells the paint layers where the objects stand that the strict layout could not place. A picture
 * or a group is drawn in the room that was kept for it, and only what no layer draws stays a box.
 */
export function placePlaceholderPaint(content, layout, places) {
  const known = places.filter((place) => place.rectangle);
  if (!known.length) return layout;
  const flowPictures = [];
  for (const { object, rectangle, pageOrdinal } of known) {
    const picture = content.pictures?.find(
      (item) => item.section === object.section && item.pictureNode === object.node,
    );
    if (picture?.geometry?.treatAsCharacter !== false) continue;
    flowPictures.push({
      section: object.section,
      pictureNode: object.node,
      pageOrdinal,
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
  if (!flowPictures.length && !groups.length) return layout;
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
    rows,
    ...(flowPictures.length && {
      flowPictures: [...(layout.flowPictures ?? []), ...flowPictures],
      spatialRows: true,
    }),
  };
}
