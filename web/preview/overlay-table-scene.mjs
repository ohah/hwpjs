import { rowPageClipContains } from './row-page-clip.mjs';

/** A table of its own over or under the text. Tables in its cells go with it. */
const overlayKey = (item) =>
  (item.tablePaintLayer === 'behind' || item.tablePaintLayer === 'front') &&
  Number.isInteger(item.tablePaintZOrder) &&
  item.positionOwnerTableNode !== undefined
    ? `${item.tablePaintLayer}:${item.section}:${item.pageOrdinal}:${item.positionOwnerTableNode}`
    : null;

/**
 * Takes the tables over and under the text out of the commands of a page. Each one is painted in one
 * go, at its place among the pictures, shapes and lines of its layer.
 */
export function splitOverlayTables(commands) {
  const page = [],
    tables = new Map();
  for (const command of commands) {
    const key = overlayKey(command.item);
    if (key === null) {
      page.push(command);
      continue;
    }
    if (!tables.has(key))
      tables.set(key, {
        layer: command.item.tablePaintLayer,
        order: command.item.tablePaintZOrder,
        commands: [],
      });
    tables.get(key).commands.push(command);
  }
  const of = (layer) => [...tables.values()].filter((table) => table.layer === layer);
  return { page, behind: of('behind'), front: of('front') };
}

/** Where a table that floats stands on its first page. */
export function overlayTableBox(layout, { section, node }) {
  const boxes = (layout.boxes ?? []).filter(
    (box) => box.section === section && box.tableNode === node,
  );
  const page = boxes.filter((box) => box.pageOrdinal === boxes[0].pageOrdinal);
  if (!page.length) return null;
  const x = Math.min(...page.map((box) => box.x)),
    y = Math.min(...page.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...page.map((box) => box.x + box.width)) - x,
    height: Math.max(...page.map((box) => box.y + box.height)) - y,
  };
}

/** Whether a picture under the text hides a table that is further under it at this point. */
export function overlayTableCovered(layout, item, x, y) {
  if (item.tablePaintLayer !== 'behind' || !Number.isInteger(item.tablePaintZOrder)) return false;
  return (layout.behindCovers ?? []).some(
    (cover) =>
      cover.zOrder > item.tablePaintZOrder &&
      x >= cover.x &&
      y >= cover.y &&
      x < cover.x + cover.width &&
      y < cover.y + cover.height &&
      rowPageClipContains(cover, x, y) &&
      cover.opaqueAt(x, y),
  );
}

/** Whether the picture hides what is under it at a point of the page. */
export function pictureOpacityProbe(item, bitmap, createCanvas) {
  let context;
  return (x, y) => {
    if (!bitmap?.width || !bitmap?.height || item.transform !== undefined) return false;
    try {
      context ??= createCanvas(1, 1)?.getContext('2d', { willReadFrequently: true });
      if (!context) return false;
      context.clearRect(0, 0, 1, 1);
      const left = Math.floor(((x - item.x) / item.width) * bitmap.width),
        top = Math.floor(((y - item.y) / item.height) * bitmap.height);
      context.drawImage(bitmap, left, top, 1, 1, 0, 0, 1, 1);
      return context.getImageData(0, 0, 1, 1).data[3] > 250;
    } catch {
      return false;
    }
  };
}
