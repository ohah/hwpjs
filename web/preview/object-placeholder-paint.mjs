import { picturePositionKey } from './picture-inline.mjs';
import { paintPlaceholderBox } from './placeholder-box-paint.mjs';

const labels = { oles: 'OLE 개체', pictures: '그림', containers: '묶음 개체' };

/**
 * Where the paint layers draw something. A picture in a group stands where the group does, and one
 * on a line is drawn with that line.
 */
export function paintedObjectKeys(layout, { lines, pictures, shapes, inlinePictures }) {
  const all = (layers) =>
    layers.flatMap((layer) => (layer ? [...layer.behind, ...layer.front] : []));
  const keys = new Set();
  const add = (section, paragraph, unit) => keys.add(picturePositionKey(section, paragraph, unit));
  for (const { line } of all([lines])) add(line.section, line.paragraph, line.anchorUnit);
  for (const { picture } of all([pictures]))
    add(
      picture.section,
      picture.owner?.paragraph ?? picture.paragraph,
      picture.anchorUnit ?? picture.owner?.anchorUnit,
    );
  for (const { drawing } of all(shapes))
    add(drawing.section, drawing.hostParagraph, drawing.anchorUnit);
  for (const { section, paragraph, anchorUnit, paintPlan } of layout.placedEllipses ?? [])
    if (paintPlan.state === 'planned') add(section, paragraph, anchorUnit);
  for (const { section, paragraph, anchorUnit, rectangle } of layout.objectPlaceholders ?? [])
    if (rectangle && inlinePictures.get(picturePositionKey(section, paragraph, anchorUnit)))
      add(section, paragraph, anchorUnit);
  return keys;
}

/** Placeholders whose object no paint layer draws. `drawn` lists the anchors already painted. */
export function undrawnObjectPlaceholders(layout, drawn) {
  return (layout.objectPlaceholders ?? []).filter(
    (item) =>
      !item.textPlaced &&
      !drawn.has(picturePositionKey(item.section, item.paragraph, item.anchorUnit)),
  );
}

export function paintObjectPlaceholders(ctx, items, scrollTop, height) {
  for (const { rectangle, kind } of items)
    if (rectangle && rectangle.y + rectangle.height > scrollTop && rectangle.y < scrollTop + height)
      paintPlaceholderBox(ctx, rectangle, scrollTop, labels[kind] ?? '개체');
}
