import { picturePositionKey } from './picture-inline.mjs';
import { drawingOutlinePoints, paintDrawingOutline } from './drawing-outline-paint.mjs';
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

// 엄격한 줄 배치가 확인되지 않은 도형은 자리를 비운 것으로 간주하지 않습니다.
// 용지 기준으로 계산한 위치와 이미 만든 표시 위치가 일치하는 빈 윤곽만 그립니다.
function placeholderOutline(item, candidate) {
  if (!candidate || item.kind !== 'drawings' || item.inCell || !item.rectangle) return null;
  const { drawing, placement, pageOrdinal } = candidate;
  const { source } = drawing;
  const box = item.rectangle;
  if (
    item.node !== drawing.drawingNode ||
    item.node !== drawing.anchorNode ||
    item.paragraph !== drawing.hostParagraph ||
    item.anchorUnit !== drawing.anchorUnit ||
    item.pageOrdinal !== pageOrdinal ||
    source.group_context !== null ||
    source.hwpxPolygon !== true ||
    source.polygon_closed !== true ||
    source.geometry?.treat_as_character !== false ||
    source.flow?.text_wrap !== 1 ||
    !Array.isArray(source.position?.relations) ||
    Array.from(source.position.relations).some((v) => v !== 0) ||
    source.position.relations.length !== 4 ||
    source.paint?.fill_node !== null ||
    source.paint.shadow_type !== 0 ||
    source.stroke_error !== null ||
    !Array.isArray(source.rendering_polygon) ||
    ![1, 2].includes(source.stroke?.style) ||
    source.text != null ||
    source.caption != null ||
    !Number.isSafeInteger(pageOrdinal) ||
    pageOrdinal < 0 ||
    !(box.width > 0 && box.height > 0) ||
    !['x', 'y', 'width', 'height'].every(
      (k) => Number.isFinite(box[k]) && Math.abs(box[k] - placement.rectangle[k]) <= 1e-8,
    )
  )
    return null;
  const origin = placement.origin ?? placement.rectangle;
  const points = drawingOutlinePoints(source, origin);
  if (
    !points ||
    points.length < 3 ||
    !points.every(
      ([x, y]) =>
        x >= box.x - 1e-8 &&
        y >= box.y - 1e-8 &&
        x <= box.x + box.width + 1e-8 &&
        y <= box.y + box.height + 1e-8,
    )
  )
    return null;
  return { source, origin };
}

/** Placeholders whose object no paint layer draws. `drawn` lists the anchors already painted. */
export function undrawnObjectPlaceholders(layout, drawn, unreserved = []) {
  const items = (layout.objectPlaceholders ?? []).filter(
    (item) =>
      !item.textPlaced &&
      !drawn.has(picturePositionKey(item.section, item.paragraph, item.anchorUnit)),
  );
  if (!unreserved.length) return items;
  const candidates = new Map();
  for (const entry of unreserved) {
    const { section, drawingNode } = entry.drawing;
    const key = section + ':' + drawingNode;
    candidates.set(key, candidates.has(key) ? null : entry);
  }
  return items.map((item) => {
    const outline = placeholderOutline(item, candidates.get(item.section + ':' + item.node));
    return outline ? { ...item, outline } : item;
  });
}

/** `previewOf` gives the picture that an object keeps of itself. A box stands in for the others. */
export function paintObjectPlaceholders(ctx, items, scrollTop, height, previewOf = () => null) {
  for (const item of items) {
    const { rectangle, kind } = item;
    if (
      !rectangle ||
      rectangle.y + rectangle.height <= scrollTop ||
      rectangle.y >= scrollTop + height
    )
      continue;
    if (
      item.outline &&
      paintDrawingOutline(ctx, item.outline.source, item.outline.origin, scrollTop)
    )
      continue;
    const preview = previewOf(item);
    if (preview)
      ctx.drawImage(
        preview,
        rectangle.x,
        rectangle.y - scrollTop,
        rectangle.width,
        rectangle.height,
      );
    else if (item.equationFrame) paintEquationFrame(ctx, rectangle, scrollTop);
    else paintPlaceholderBox(ctx, rectangle, scrollTop, labels[kind] ?? '개체');
  }
}

/** The objects of a list under the text, over it and among it. */
export function placeholderLayers(items, oles = []) {
  const layers = { behind: [], front: [], page: [] };
  for (const item of items) {
    // 줄을 밀어내는 도형의 윤곽은 일반 도형처럼 본문 표를 그린 뒤에 놓습니다.
    if (item.outline) {
      layers.front.push({ item, source: null, order: item.outline.source.flow.z_order });
      continue;
    }
    const source =
      item.kind === 'oles'
        ? (oles.find((ole) => ole.section === item.section && ole.oleNode === item.node)?.source ??
          null)
        : null;
    const flow = source?.flow;
    const layer = { 2: 'behind', 3: 'front' }[flow?.text_wrap] ?? 'page';
    const equationFrame =
      item.inCell === true &&
      source?.object_type === 'EQUATION' &&
      source.geometry?.treat_as_character === true &&
      source.binary_item_id;
    layers[layer].push({
      item: equationFrame ? { ...item, equationFrame: true } : item,
      source,
      order: flow?.z_order,
    });
  }
  return layers;
}

// The viewer marks the extent of an equation with no presentation. The frame
// is still an undrawn object and must keep the preview and print warning.
function paintEquationFrame(ctx, box, scrollTop) {
  const { x, width, height } = box;
  const y = box.y - scrollTop;
  ctx.save();
  try {
    ctx.strokeStyle = '#000';
    ctx.lineWidth = 0.5;
    ctx.strokeRect(x, y, width, height);
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + width, y + height);
    ctx.moveTo(x, y + height);
    ctx.lineTo(x + width, y);
    ctx.stroke();
  } finally {
    ctx.restore();
  }
}
