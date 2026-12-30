import { markGroupAnchors } from './floating-polygon-anchor-units.mjs';
import { projectHwp5GroupCurves } from './hwp5-group-curve-content.mjs';
import { projectHwp5GroupGeometry } from './hwp5-group-geometry-projection.mjs';
import { projectHwp5DrawingText } from './hwp5-drawing-text-projection.mjs';
import { projectHwp5PictureGeometry } from './hwp5-picture-geometry.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { bindHwp5RootPictureCaptions } from './hwp5-picture-caption-bindings.mjs';
import { bindHwp5RootGroupCaptions } from './hwp5-group-caption-bindings.mjs';
import { projectHwp5RectangleGeometry } from './hwp5-rectangle-geometry-projection.mjs';
import { assembleHwp5RectangleContent } from './hwp5-rectangle-content-projection.mjs';

export function projectHwp5GroupContent(content) {
  if ((content.hwp5Drawings ?? []).some((row) => row.source.kind_id !== 0x24636f6e))
    return { state: 'unavailable', error: 'UnsupportedMixedHwp5GroupRoots' };
  return assembleHwp5GroupContent(content);
}

// Caller validates mixed root kinds; geometry/text inventories remain complete.
export function assembleHwp5GroupContent(content) {
  const fail = (error) => ({ state: 'unavailable', error });
  const geometry = projectHwp5GroupGeometry(content);
  if (geometry.state !== 'projected') return geometry;
  for (const binding of geometry.lineBindings) {
    const lines = (content.lines ?? []).filter(
      (row) =>
        row.section === binding.section &&
        row.anchorNode === binding.lineNode &&
        row.groupContext?.rootAnchor === binding.rootAnchor &&
        row.groupContext?.parentContainer === binding.parentContainer,
    );
    if (lines.length !== 1 || content.lineErrors?.some((row) => row.section === binding.section))
      return fail('IncompleteHwp5GroupedLineSources');
  }
  const text = projectHwp5DrawingText(content);
  if (text.state !== 'projected') return text;
  // Keep the complete text inventory: filtering paragraphs by root kind loses
  // sibling captions and breaks the native paragraph identities used by edits.
  const rectangleRoots = (content.hwp5Drawings ?? []).filter(
    (row) => row.source.kind_id === 0x24726563,
  );
  let rootDrawings = [];
  if (rectangleRoots.length) {
    const rootGeometry = projectHwp5RectangleGeometry({ ...content, hwp5Drawings: rectangleRoots });
    if (rootGeometry.state !== 'projected') return rootGeometry;
    const rootContent = assembleHwp5RectangleContent(content, rootGeometry, text);
    if (rootContent.state !== 'projected') return rootContent;
    rootDrawings = rootContent.content.drawings;
  }
  const captionedGroups = bindHwp5RootGroupCaptions(content, geometry.containers, text.bindings);
  if (captionedGroups.state !== 'projected') return captionedGroups;
  const pictureRoots = new Set(
    (content.hwp5Drawings ?? [])
      .filter((row) => row.source.kind_id === 0x24706963)
      .map((row) => `${row.section}:${row.componentNode}`),
  );
  const groupRoots = new Set(
    captionedGroups.containers
      .filter((row) => row.source.group_context === null)
      .map((row) => `${row.section}:${row.containerNode}`),
  );
  const rectangleKeys = new Set(rootDrawings.map((row) => `${row.section}:${row.drawingNode}`));
  if (
    text.bindings.some(
      (row) =>
        row.kind === 'caption' &&
        !pictureRoots.has(`${row.section}:${row.drawingNode}`) &&
        !groupRoots.has(`${row.section}:${row.drawingNode}`) &&
        !rectangleKeys.has(`${row.section}:${row.drawingNode}`),
    )
  )
    return fail('UnsupportedHwp5GroupCaption');
  if (content.hwp5DrawingStyleErrors?.length) return fail('IncompleteHwp5GroupPaintSources');
  const pictures = projectHwp5PictureGeometry(content);
  if (pictures.state !== 'projected') return pictures;
  const captionedPictures = bindHwp5RootPictureCaptions(content, pictures.pictures, text.bindings);
  if (captionedPictures.state !== 'projected') return captionedPictures;
  const rectangles = [...rootDrawings],
    polygons = [],
    drawings = [...rootDrawings];
  const printBodies = new Map(
    (content.hwp5DrawingBodies ?? [])
      .filter((body) => body.groupTextPrintProof)
      .map((body) => [`${body.section}:${body.listNode}`, body]),
  );
  for (const shape of [...geometry.rectangles, ...geometry.polygons]) {
    const styles = (content.hwp5DrawingStyles ?? []).filter(
      (row) =>
        row.section === shape.section &&
        row.component_node === shape.drawingNode &&
        row.owner_node === shape.source.component.owner_node,
    );
    if (styles.length !== 1) return fail('MissingHwp5GroupPaintSource');
    const style = structuredClone(styles[0]);
    if (shape.source.rendering_polygon?.length === 2 && shape.source.polygon_closed === false)
      style.openSegment = true;
    if (
      shape.source.polygon_closed === false &&
      [3, 4].includes(shape.source.rendering_polygon?.length) &&
      style.fileVersion === 0x05010001 &&
      style.fill_flags === 0 &&
      style.shadow?.kind === 0 &&
      [0xc1030041, 0xd0000c41].includes(style.border.attributes.raw)
    )
      style.concaveEnd = style.border.attributes.raw === 0xc1030041 ? 'last' : 'first';
    const paint = hwp5DrawingPaintPlan(style);
    if (paint.state !== 'planned') return paint;
    const bindings = text.bindings.filter(
      (row) => row.section === shape.section && row.drawingNode === shape.drawingNode,
    );
    if (bindings.length > 1) return fail('AmbiguousHwp5GroupText');
    const polygon = shape.source.rendering_polygon !== undefined;
    if (polygon && bindings.length) return fail('UnsupportedHwp5GroupPolygonText');
    if (shape.source.rendering_polygon?.length === 2 && paint.fill.state !== 'none')
      return fail('UnsupportedHwp5PolylineFill');
    const source = {
      ...shape.source,
      ...(style.concaveEnd && { concaveEnd: style.concaveEnd }),
      text: bindings[0]?.text ?? null,
      caption: null,
      stroke: paint.stroke,
      paint: paint.paint,
    };
    const group = source.group_context;
    const printBody = printBodies.get(`${shape.section}:${source.text?.list_node}`);
    const proof = printBody?.groupTextPrintProof;
    const groupedTextboxInsetsSource =
      !polygon &&
      group &&
      proof &&
      proof.owner_node === shape.drawingNode &&
      proof.root_node === group.root_anchor &&
      proof.parent_container_node === group.parent_container &&
      source.component.owner_node === proof.parent_container_node;
    const current = {
      ...shape,
      source,
      hwp5Style: style,
      fillPlan: paint.fill,
      ...(groupedTextboxInsetsSource ? { groupedTextboxInsetsSource: true } : {}),
      ...(groupedTextboxInsetsSource && source.text.margins.every((margin) => margin === 0)
        ? { plainUnlinkedGroupText: true }
        : {}),
    };
    (polygon ? polygons : rectangles).push(current);
    if (bindings.length) drawings.push(current);
  }
  const groupCurves = projectHwp5GroupCurves(
    content,
    captionedGroups.containers,
    geometry.curveBindings,
    text.bindings,
  );
  const curveTextSources = groupCurves.filter((curve) => curve.source.text);
  const curveOwners = new Map(
    curveTextSources.map((curve) => [
      `${curve.section}:${curve.curveNode}`,
      curve.source.text.list_node,
    ]),
  );
  if (curveOwners.size !== curveTextSources.length) return fail('AmbiguousHwp5GroupText');
  for (const paragraph of text.paragraphs) {
    const link = paragraph.drawingText;
    if (!link) continue;
    const list = curveOwners.get(`${paragraph.section}:${link.drawingNode}`);
    if (list !== undefined && list === link.listNode) link.textNode = list;
  }
  if (
    text.bindings.some(
      (binding) =>
        !(
          binding.kind === 'body' &&
          curveOwners.get(`${binding.section}:${binding.drawingNode}`) === binding.listNode
        ) &&
        !(
          binding.kind === 'body' &&
          content.hwp5EllipseLabels?.some(
            (label) =>
              label.section === binding.section &&
              label.drawingNode === binding.drawingNode &&
              label.listNode === binding.listNode,
          )
        ) &&
        !drawings.some(
          (row) => row.section === binding.section && row.drawingNode === binding.drawingNode,
        ) &&
        !captionedPictures.pictures.some(
          (row) =>
            binding.kind === 'caption' &&
            row.section === binding.section &&
            row.pictureNode === binding.drawingNode &&
            row.caption?.caption_node === binding.caption?.caption_node,
        ) &&
        !captionedGroups.containers.some(
          (row) =>
            binding.kind === 'caption' &&
            row.section === binding.section &&
            row.containerNode === binding.drawingNode &&
            row.source.caption?.caption_node === binding.caption?.caption_node,
        ),
    )
  )
    return fail('MissingHwp5GroupTextGeometry');
  return {
    state: 'projected',
    content: {
      ...content,
      paragraphs: markGroupAnchors(text.paragraphs, captionedGroups.containers),
      containers: captionedGroups.containers,
      groupCurves,
      ...(curveTextSources.length ? { curveTextSources } : {}),
      rectangles,
      polygons,
      drawings,
      pictures: captionedPictures.pictures,
    },
  };
}
