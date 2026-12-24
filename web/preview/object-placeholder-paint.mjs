import { picturePositionKey } from './picture-inline.mjs';
import { paintPlaceholderBox } from './placeholder-box-paint.mjs';

const labels = { oles: 'OLE 개체', pictures: '그림', containers: '묶음 개체' };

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
