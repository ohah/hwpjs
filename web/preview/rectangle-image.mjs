import { selectedSolidFill } from './drawing-solid-fill.mjs';
import { selectedTableImageFill } from './table-image-fill.mjs';
import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { colorrefCss } from './colorref-css.mjs';

// Same namespace as table_background_source_bytes.zig. The next range belongs to bullets.
const first = 0xe0000000;
export const rectangleImageId = (key) =>
  Number.isInteger(key) && key >= first && key < 0xf0000000 ? key - first : null;

export function rectangleImageTarget(item) {
  if (item.fill?.state !== 'image') return null;
  const { section, drawingNode } = item.drawing ?? item;
  if (!Number.isSafeInteger(drawingNode) || drawingNode < 0 || drawingNode >= 0x10000000)
    return null;
  return { section, listNode: first + drawingNode };
}

export function rectangleImages(content, layout, rectangles, layers) {
  const items = (layout.placedDrawings ?? []).filter((d) => d.fill?.state === 'image');
  if (
    content.rectangles?.length &&
    content.fillBrushReports?.some(({ report }) => report?.nodes?.some((n) => n.kind === 'image'))
  ) {
    const { front, behind } = rectangles ?? layers(content, layout);
    for (const item of [...front, ...behind]) if (item.fill?.state === 'image') items.push(item);
  }
  return items;
}

export function visibleRectangleImages(items, metrics) {
  const result = [];
  for (const item of items) {
    const { x, y, width, height } = item.rectangle;
    if (
      y + height <= metrics.logicalScrollTop ||
      y >= metrics.logicalScrollTop + metrics.logicalHeight ||
      x + width <= metrics.logicalScrollLeft ||
      x >= metrics.logicalScrollLeft + metrics.logicalWidth
    )
      continue;
    const target = rectangleImageTarget(item);
    if (target) result.push(target);
  }
  return result;
}

// No image rotation, tiling or tone adjustment is implied by this profile.
export function rectangleImageGeometry(source) {
  return (
    source?.group_context === null &&
    source.rendering_polygon === undefined &&
    source.rectangle != null &&
    drawingAxisGeometry(source)
  );
}

export function selectedRectangleImage(selected, source) {
  if (
    selected.state !== 'selected' ||
    selected.brush.direct_children !== 2 ||
    selected.nodes.length !== 3 ||
    source?.paint?.shadow_type !== 0 ||
    !rectangleImageGeometry(source)
  )
    return null;
  const [plain, ...nodes] = selected.nodes;
  if (plain.kind !== 'win_brush' || plain.parent_node_index !== null) return null;
  const brush = { ...selected.brush, direct_children: 1 };
  const base = selectedSolidFill({ ...selected, brush, nodes: [plain] });
  const image = selectedTableImageFill({ ...selected, brush, nodes });
  if (base.state !== 'solid' || image.state !== 'image' || image.mode !== 'TOTAL' || image.tone)
    return null;
  return { ...image, baseColor: base.color };
}

export function hwp5RectangleImage(style) {
  const image = style.image,
    picture = image?.picture;
  const baseColor = colorrefCss(style.pattern?.background);
  if (
    style.closedRectangle !== true ||
    style.fileVersion !== 0x05010001 ||
    style.borderLayout !== 'observed13' ||
    style.tailLayout !== 'alpha_shadow_metadata' ||
    style.fill_flags !== 3 ||
    style.pattern?.kind !== -1 ||
    !baseColor ||
    style.additional_bytes !== 0 ||
    style.shadow?.kind !== 0 ||
    style.metadata?.reserved !== 0 ||
    style.alpha?.image !== 0 ||
    style.alpha.pattern !== 0 ||
    image?.mode !== 5 ||
    picture?.effect !== 0 ||
    picture.brightness !== 0 ||
    picture.contrast !== 0 ||
    !Number.isInteger(picture.bin_data_id) ||
    picture.bin_data_id < 1 ||
    picture.bin_data_id > 65535
  )
    return null;
  return {
    state: 'image',
    mode: 'TOTAL',
    resourceId: String(picture.bin_data_id),
    baseColor,
    rasterParity: 'unverified',
  };
}

// Resolve the current component again at read time. A resource key never names a BinData directly.
export function readRectangleImage(editor, section, node) {
  const own = (rows) => {
    const matches = rows.filter((row) => row.component_node === node);
    if (matches.length !== 1) throw Error('MissingHwp5RectangleImageOwner');
    return matches[0];
  };
  const root = own(editor.drawingSources(section));
  const shape = own(editor.drawingComponentSources(section));
  own(editor.drawingRectangleCorners(section));
  const profile = { border: 'observed13', tail: 'alpha_shadow_metadata' };
  const style = own(editor.drawingStyleSources(section, profile));
  if (
    root.kind_id !== 0x24726563 ||
    shape.kind_id !== root.kind_id ||
    shape.second_id == null ||
    !Number.isInteger(root.control_node) ||
    root.control_node !== shape.owner_node ||
    root.control_node !== style.owner_node ||
    !style.fill_known ||
    style.extra_bytes !== 0
  )
    throw Error('InvalidHwp5RectangleImageOwner');
  const fill = hwp5RectangleImage({
    ...style,
    closedRectangle: true,
    fileVersion: editor.fileVersion(),
    borderLayout: profile.border,
    tailLayout: profile.tail,
  });
  if (!fill) throw Error('MissingHwp5RectangleImageFill');
  return editor.binaryResource(Number(fill.resourceId), { maxBytes: 32 * 1024 * 1024 });
}
