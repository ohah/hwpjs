import { drawingPageAnchor } from './drawing-page-anchor.mjs';
import { isFixedNoOverlapTextboxWrap } from './fixed-textbox-wrap-policy.mjs';
import { placeFloatingDrawing, drawingPagePlacementOptions } from './drawing-placement.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { drawingRotatedGeometry } from './drawing-rotated-geometry.mjs';
import { drawingRootSource } from './drawing-text-page-projection.mjs';
import { projectGroupedRectangle } from './grouped-rectangle-page-projection.mjs';
import { groupedPaintLayer, reservesGroup } from './grouped-paint-layer.mjs';
import { drawingPlace, eachPageInstance } from './repeated-shapes.mjs';

function headerOutlinePlacements(drawing, owner, hosts, layout) {
  const cell = owner.tableCell;
  if (layout.state !== 'paginated' || !cell) return null;
  const ordinals = new Map();
  for (const host of hosts) {
    const ordinal = host.pageOrdinal;
    const page = layout.pages?.[ordinal];
    if (
      !Number.isSafeInteger(ordinal) ||
      ordinal < 0 ||
      ordinals.has(ordinal) ||
      page?.ordinal !== ordinal ||
      page.section !== (host.sheetSection ?? drawing.section) ||
      (host.sheetSection !== undefined &&
        !layout.inheritedHeaderPages?.some(
          (item) =>
            item.sourceSection === drawing.section &&
            item.pageOrdinal === ordinal &&
            item.sheetSection === host.sheetSection,
        )) ||
      !page.header ||
      host.pageArea !== 'header' ||
      host.tableNode !== cell.tableNode ||
      host.listNode !== cell.listNode
    )
      return null;
    ordinals.set(ordinal, host.sheetSection);
  }
  const placements = (layout.placedDrawings ?? []).filter(
    (item) => item.section === drawing.section && item.drawingNode === drawing.drawingNode,
  );
  if (placements.length !== ordinals.size) return null;
  for (const item of placements) {
    if (
      !ordinals.has(item.pageOrdinal) ||
      ordinals.get(item.pageOrdinal) !== item.sheetSection ||
      item.hostParagraph !== drawing.hostParagraph ||
      item.anchorUnit !== drawing.anchorUnit ||
      item.pageArea !== 'header' ||
      (item.source !== undefined && item.source !== drawing.source)
    )
      return null;
    ordinals.delete(item.pageOrdinal);
  }
  return placements;
}

// 테두리 계층만 조합합니다. 내부 텍스트·채우기 완료 여부와 분리합니다.
export function previewDrawingOutlineLayers(content, layout) {
  const result = { behind: [], front: [], unavailable: [], height: layout.height };
  for (const [drawing, view] of eachPageInstance(content.drawings ?? [], layout, drawingPlace)) {
    const reject = (error) =>
      result.unavailable.push({
        section: drawing.section,
        drawingNode: drawing.drawingNode,
        error,
      });
    const source = drawing.source;
    if (source?.stroke?.style === 0) continue;
    if (source?.group_context) {
      const root = drawingRootSource(drawing, content.containers);
      if (root.state !== 'selected') {
        reject(root.error);
        continue;
      }
      const order = signedInt32(root.source.flow?.z_order);
      // Keep the original optional property read, including a possible getter.
      void root.source.flow?.text_wrap;
      const reserved = layout.rows.some(
        (row) =>
          row.section === drawing.section &&
          row.paragraph === drawing.hostParagraph &&
          row.startUnit <= drawing.anchorUnit &&
          drawing.anchorUnit < row.endUnit &&
          reservesGroup(row, root.source.container_node),
      );
      const layer = groupedPaintLayer(root.source, reserved);
      if (order === null || layer === null) {
        reject('UnsupportedDrawingOutlineFlow');
        continue;
      }
      const placement = projectGroupedRectangle(
        drawing,
        layout.estimatedGroupSizes?.get(root.source) ?? root.source,
        content.paragraphs,
        layout.rows,
      );
      if (placement.state !== 'placed') {
        reject(placement.error ?? placement.state);
        continue;
      }
      const points = drawingOutlinePoints(source, placement.origin);
      if (!points) {
        reject('UnsupportedDrawingOutlineStroke');
        continue;
      }
      result[layer].push({ drawing, origin: placement.origin, zOrder: order });
      result.height = Math.max(result.height, ...points.map((p) => p[1]));
      continue;
    }
    const owner = content.paragraphs.filter(
      (p) => p.section === drawing.section && p.paragraph === drawing.hostParagraph,
    );
    if (owner.length !== 1 || owner[0].text?.[drawing.anchorUnit] !== '\ufffc') {
      reject('InvalidDrawingPageAnchor');
      continue;
    }
    const hosts = view.rows.filter(
      (row) =>
        row.kind === 'text' &&
        row.section === drawing.section &&
        row.paragraph === drawing.hostParagraph &&
        row.startUnit <= drawing.anchorUnit &&
        drawing.anchorUnit < row.endUnit,
    );
    const header =
      content.format === 'hwpx' &&
      owner[0].tableCell &&
      hosts.some((host) => host.pageArea === 'header');
    if (!header && hosts.length !== 1) {
      reject('AmbiguousDrawingPageAnchor');
      continue;
    }
    const inline = source?.geometry?.treat_as_character === true;
    if (
      !Array.isArray(source?.rendering?.flip) ||
      source.rendering.flip.length !== 2 ||
      ((source.rendering.angle !== 0 || source.rendering.flip.some((v) => v !== false)) &&
        !drawingRotatedGeometry(source)) ||
      source.rendering.reverse === true
    ) {
      reject('UnsupportedDrawingOutlineTransform');
      continue;
    }
    const zOrder = signedInt32(source.flow?.z_order),
      wrap = source.flow?.text_wrap;
    const fixedWrap = isFixedNoOverlapTextboxWrap(source);
    // The page flow gives a place to a drawing in the text line and to one that the text goes
    // around. The wrap of the former has no meaning.
    const placed = (layout.placedDrawings ?? []).some(
      (item) => item.section === drawing.section && item.drawingNode === drawing.drawingNode,
    );
    if (
      zOrder === null ||
      !(inline || [2, 3].includes(wrap) || fixedWrap || (placed && [0, 1].includes(wrap)))
    ) {
      reject('UnsupportedDrawingOutlineFlow');
      continue;
    }
    if (header) {
      const aliases = (content.rectangles ?? []).filter(
        (item) => item.section === drawing.section && item.drawingNode === drawing.drawingNode,
      );
      const alias = aliases[0];
      const placements =
        wrap === 3 &&
        !inline &&
        !fixedWrap &&
        source.group_context === null &&
        aliases.length === 1 &&
        alias.anchorNode === drawing.drawingNode &&
        alias.hostParagraph === drawing.hostParagraph &&
        alias.anchorUnit === drawing.anchorUnit
          ? headerOutlinePlacements(drawing, owner[0], hosts, layout)
          : null;
      if (!placements) {
        reject('AmbiguousDrawingPageAnchor');
        continue;
      }
      const paths = placements.map((item) => drawingOutlinePoints(source, item.rectangle));
      if (paths.some((points) => !points)) {
        reject('UnsupportedDrawingOutlineStroke');
        continue;
      }
      for (const [index, { rectangle: origin, pageOrdinal }] of placements.entries()) {
        result.front.push({ drawing, origin, zOrder, pageOrdinal });
        result.height = Math.max(result.height, ...paths[index].map((point) => point[1]));
      }
      continue;
    }
    const pageOrdinal = hosts[0].cellDrawingSpacer
      ? drawingPageAnchor(drawing, content.paragraphs, view.rows).host?.pageOrdinal
      : hosts[0].pageOrdinal;
    const current = (layout.placedDrawings ?? []).filter(
      (item) =>
        item.section === drawing.section &&
        item.drawingNode === drawing.drawingNode &&
        item.hostParagraph === drawing.hostParagraph &&
        item.anchorUnit === drawing.anchorUnit &&
        item.pageOrdinal === pageOrdinal,
    );
    if (fixedWrap) {
      const reserved = (layout.drawingWrapReservations ?? []).filter(
        (item) => item.section === drawing.section && item.drawingNode === drawing.drawingNode,
      );
      if (
        layout.state !== 'paginated' ||
        layout.pageLayoutMode !== 'measured-drawing-body' ||
        current.length !== 1 ||
        reserved.length !== 1 ||
        reserved[0].pageOrdinal !== current[0].pageOrdinal ||
        ['x', 'y', 'width', 'height'].some(
          (key) => reserved[0].rectangle?.[key] !== current[0].rectangle?.[key],
        )
      ) {
        reject('MissingFixedDrawingWrapPlacement');
        continue;
      }
    }
    if (inline && current.length !== 1) {
      reject('AmbiguousInlineDrawingOutline');
      continue;
    }
    if (current.length > 1) {
      reject('AmbiguousDrawingOutlinePlacement');
      continue;
    }
    if (
      !current.length &&
      !inline &&
      (source?.position?.relations?.[0] === 2 || source?.position?.relations?.[1] === 3)
    ) {
      reject('MissingDrawingParagraphReference');
      continue;
    }
    const placement =
      current.length === 1
        ? { state: 'placed', rectangle: current[0].rectangle }
        : placeFloatingDrawing(drawing, hosts[0].referenceBoxes, drawingPagePlacementOptions);
    if (placement.state !== 'placed') {
      reject(placement.state);
      continue;
    }
    const points = drawingOutlinePoints(source, placement.rectangle);
    if (!points) {
      reject('UnsupportedDrawingOutlineStroke');
      continue;
    }
    result[wrap === 2 && !inline ? 'behind' : 'front'].push({
      drawing,
      origin: placement.rectangle,
      zOrder,
      ...(view.repeated && { pageOrdinal: hosts[0].pageOrdinal }),
    });
    result.height = Math.max(result.height, ...points.map((p) => p[1]));
  }
  for (const list of [result.behind, result.front]) list.sort((a, b) => a.zOrder - b.zOrder);
  return result;
}
