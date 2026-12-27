import { inlinePictureRowPlacement } from './inline-picture-row-placement.mjs';
import { pictureVisualBounds } from './picture-visual-bounds.mjs';

// 비트맵 소유권만 선택합니다. 원본 그림/전체 배치 목록은 바꾸지 않습니다.
export function visiblePictureTargets(index, layers, rows, viewport) {
  const found = new Map();
  const intersects = (box) =>
    box &&
    [box.x, box.y, box.width, box.height, box.x + box.width, box.y + box.height].every(
      Number.isFinite,
    ) &&
    box.width > 0 &&
    box.height > 0 &&
    box.x + box.width >= viewport.x &&
    box.x <= viewport.x + viewport.width &&
    box.y + box.height >= viewport.y &&
    box.y <= viewport.y + viewport.height;
  // Sort only the requests. The drawing layers keep their original paint order.
  const add = (picture, box) => {
    if (!intersects(box)) return;
    const id = `${picture.section}:${picture.pictureNode}`;
    const width =
      Math.min(box.x + box.width, viewport.x + viewport.width) - Math.max(box.x, viewport.x);
    const height =
      Math.min(box.y + box.height, viewport.y + viewport.height) - Math.max(box.y, viewport.y);
    const area = width * height;
    if (!found.has(id) || area > found.get(id).area)
      found.set(id, { section: picture.section, pictureNode: picture.pictureNode, area });
  };
  for (const item of [...layers.behind, ...layers.front])
    add(item.picture, item.visualBounds ?? item);
  const byParagraph = new Map();
  for (const item of index.values())
    if (item) {
      const id = `${item.picture.section}:${item.picture.paragraph}`,
        list = byParagraph.get(id) ?? [];
      list.push(item);
      byParagraph.set(id, list);
    }
  for (const [ordinal, row] of rows.entries())
    if (row.kind === 'text') {
      for (const item of byParagraph.get(`${row.section}:${row.paragraph}`) ?? []) {
        const placement = inlinePictureRowPlacement(item, row, ordinal);
        if (placement.state === 'placed')
          add(item.picture, pictureVisualBounds(item.picture, placement.rectangle));
      }
    }
  return [...found.values()]
    .sort((a, b) => b.area - a.area)
    .map(({ section, pictureNode }) => ({ section, pictureNode }));
}
