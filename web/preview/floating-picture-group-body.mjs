import { initialGroupPapers } from './paper-group-anchor.mjs';
import { measureWithoutAnchors } from './anchor-unit-lookup.mjs';
import { isHwp5FloatingGroupCaption } from './hwp5-floating-group-caption.mjs';
import { previewRectangleLayers } from './rectangle-layers.mjs';
import { lineCollisionFootprint } from './line-collision-footprint.mjs';
import { previewLineLayers } from './line-layers.mjs';
import { sameGroupedCurveTextOwner } from './grouped-curve-text-owner.mjs';
import { estimateTextboxGroup } from './estimated-textbox-group.mjs';
import { groupedDescendants } from './grouped-descendants.mjs';
import { groupCaptionParagraphKeys } from './inline-group-caption-projection.mjs';
import { resolveDrawingWrapReservations } from './drawing-wrap-reservations.mjs';
import { layoutDrawingWrapBody } from './drawing-wrap-body-flow.mjs';
import { drawingPageReference } from './drawing-page-reference.mjs';
import { placeGroupedRoot } from './grouped-root-placement.mjs';
import { curveLayoutDiagnostics } from './curve-layout-diagnostics.mjs';
import { layoutGroupedCurveText } from './grouped-curve-text-layout.mjs';
import { projectGroupedCurve } from './grouped-curve-page-projection.mjs';
import { curvePaintPlan } from './curve-paint.mjs';
import { projectGroupedEllipse } from './grouped-ellipse-page-projection.mjs';
import { ellipsePaintGeometry, ellipsePaintPlan } from './ellipse-paint.mjs';
import { projectGroupedRectangle } from './grouped-rectangle-page-projection.mjs';
import { drawingColumnContext } from './drawing-column-context.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { layoutGroupedDrawingText } from './grouped-drawing-text-layout.mjs';
import { drawingShadowSupported } from './drawing-shadow-policy.mjs';
import { drawingOutlinePoints } from './drawing-outline-paint.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { projectGroupedPicturePage } from './grouped-picture-page-projection.mjs';
import { projectNestedGroupCaptions } from './nested-group-caption-projection.mjs';
import { projectFloatingGroupCaption } from './floating-group-caption-projection.mjs';
import { groupRootCollisionFootprint } from './group-root-collision-footprint.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';
import { inlinePictureIndex } from './picture-inline.mjs';
import { pictureTextMeasure } from './picture-text-measurement.mjs';
import { tableAnchorCoverage } from './table-anchor-coverage.mjs';
import { pictureVisualBounds } from './picture-visual-bounds.mjs';
import { pictureFramePaperFit } from './picture-caption-page-fit.mjs';

// Root reservations include pictures and captions; body pagination stays shared.
export function layoutFloatingPictureGroupBody(
  content,
  measure,
  maxRows,
  layoutBody,
  wrappedPolygons = [],
) {
  const fail = (error) => ({ state: 'unavailable', error });
  if (
    typeof measure !== 'function' ||
    typeof layoutBody !== 'function' ||
    !Number.isSafeInteger(maxRows) ||
    maxRows < 1
  )
    return fail('InvalidFloatingPictureGroupBudget');
  let containers = content.containers ?? [],
    roots = containers.filter((c) => c.source?.group_context === null);
  const estimatedGroupSizes = new Map(),
    key = (section, node) => `${section}:${node}`;
  if (
    !roots.length ||
    content.pageSettings?.length !== 1 ||
    content.limited ||
    content.window ||
    roots.some(
      (root) =>
        root.source?.group_context !== null ||
        root.source.geometry?.treat_as_character !== false ||
        (![0, 1].includes(root.source.flow?.text_wrap) &&
          !isHwp5FloatingGroupCaption(content, root)),
    )
  )
    return fail('UnsupportedFloatingPictureGroups');
  const captionKeys = groupCaptionParagraphKeys(containers, content.paragraphs);
  if (!captionKeys) return fail('IncompleteFloatingGroupCaptionOwnership');
  const childIds = new Set(),
    rectangleIds = new Set(),
    polygonIds = new Set(),
    polygonsByRoot = new Map(),
    ellipseIds = new Set(),
    lineIds = new Set(),
    linesByRoot = new Map(),
    curveIds = new Set(),
    curvesByRoot = new Map(),
    ellipsesByRoot = new Map(),
    rectanglesByRoot = new Map(),
    descendantsByRoot = new Map(),
    textDrawings = new Map(),
    textCurves = new Set(),
    rootIds = new Set(),
    nestedIds = new Set(),
    anchors = [];
  for (const root of roots) {
    const id = key(root.section, root.containerNode);
    const hosts = content.paragraphs.filter(
      (p) => p.section === root.section && p.paragraph === root.hostParagraph,
    );
    if (
      rootIds.has(id) ||
      hosts.length !== 1 ||
      hosts[0].tableCell ||
      hosts[0].drawingText ||
      hosts[0].drawingCaption ||
      hosts[0].text[root.anchorUnit] !== '\ufffc'
    )
      return fail('InvalidFloatingPictureGroupHost');
    rootIds.add(id);
    let children;
    try {
      children = groupedDescendants(root, containers);
    } catch (error) {
      return fail(error.message);
    }
    descendantsByRoot.set(id, children);
    const rectangles = [],
      ellipses = [],
      curves = [],
      lines = [],
      polygons = [];
    let leaves = 0;
    for (const child of children) {
      if (child.kind === 'container') {
        nestedIds.add(key(root.section, child.node));
        continue;
      }
      if (child.kind === 'caption') continue;
      if (!['rectangle', 'picture', 'ellipse', 'curve', 'line', 'polygon'].includes(child.kind))
        return fail('UnsupportedFloatingPictureGroupChildren');
      leaves++;
      if (child.kind === 'rectangle') {
        const id = key(root.section, child.node);
        const matches = (content.rectangles ?? []).filter(
          (r) =>
            r.section === root.section &&
            r.drawingNode === child.node &&
            r.source?.group_context?.root_anchor === root.containerNode &&
            r.source.group_context.parent_container === child.parent &&
            r.hostParagraph === root.hostParagraph &&
            r.anchorUnit === root.anchorUnit,
        );
        if (matches.length !== 1 || rectangleIds.has(id))
          return fail('AmbiguousFloatingGroupRectangle');
        const texts = (content.drawings ?? []).filter(
          (d) => d.section === root.section && d.drawingNode === child.node,
        );
        if (texts.length > 1) return fail('AmbiguousFloatingGroupTextbox');
        if (texts.length) {
          if (
            !texts[0].source.text ||
            texts[0].hostParagraph !== root.hostParagraph ||
            texts[0].anchorUnit !== root.anchorUnit ||
            texts[0].source.group_context?.root_anchor !== root.containerNode ||
            texts[0].source.group_context.parent_container !== child.parent
          )
            return fail('InvalidFloatingGroupTextboxOwner');
          textDrawings.set(id, texts[0]);
        }
        rectangleIds.add(id);
        rectangles.push(matches[0]);
        continue;
      }
      if (child.kind === 'ellipse') {
        const id = key(root.section, child.node);
        const matches = (content.ellipses ?? []).filter(
          (item) => item.section === root.section && item.source.node === child.node,
        );
        const source = matches[0]?.source;
        const group = source?.common?.group_context;
        if (
          matches.length !== 1 ||
          ellipseIds.has(id) ||
          group?.root_anchor !== root.containerNode ||
          group.parent_container !== child.parent ||
          source.owner?.anchor_node !== root.containerNode ||
          source.owner.paragraph !== root.hostParagraph + 1 ||
          source.owner.anchor_unit !== root.anchorUnit
        )
          return fail('AmbiguousFloatingGroupEllipse');
        ellipseIds.add(id);
        ellipses.push(matches[0]);
        continue;
      }
      if (child.kind === 'polygon') {
        const id = key(root.section, child.node);
        const matches = (content.polygons ?? []).filter(
          (polygon) => polygon.section === root.section && polygon.drawingNode === child.node,
        );
        const [polygon] = matches;
        const source = polygon?.source;
        if (
          matches.length !== 1 ||
          polygonIds.has(id) ||
          source.hwpxPolygon !== true ||
          typeof source.polygon_closed !== 'boolean' ||
          source.group_context?.root_anchor !== root.containerNode ||
          source.group_context.parent_container !== child.parent ||
          polygon.hostParagraph !== root.hostParagraph ||
          polygon.anchorUnit !== root.anchorUnit
        )
          return fail('UnsupportedFloatingGroupPolygon');
        polygonIds.add(id);
        polygons.push(polygon);
        continue;
      }
      if (child.kind === 'line') {
        const id = key(root.section, child.node);
        const matches = (content.lines ?? []).filter(
          (line) => line.section === root.section && line.lineNode === child.node,
        );
        const line = matches[0];
        if (
          content.format !== 'hwpx' ||
          matches.length !== 1 ||
          lineIds.has(id) ||
          line.anchorNode !== root.containerNode ||
          line.paragraph !== root.hostParagraph ||
          line.anchorUnit !== root.anchorUnit
        )
          return fail('AmbiguousFloatingGroupLine');
        lineIds.add(id);
        lines.push(line);
        continue;
      }
      if (child.kind === 'curve') {
        const id = key(root.section, child.node);
        const matches = (content.groupCurves ?? []).filter(
          (item) => item.section === root.section && item.curveNode === child.node,
        );
        const curve = matches[0];
        if (matches.length !== 1 || curveIds.has(id) || curve.parentContainer !== child.parent)
          return fail('UnsupportedFloatingGroupCurve');
        if (curve.source.text != null) {
          const typed = (content.curveTextSources ?? []).filter(
            (item) => item.section === curve.section && item.curveNode === curve.curveNode,
          );
          if (
            typed.length !== 1 ||
            !sameGroupedCurveTextOwner(curve, typed[0]) ||
            typed[0].hostParagraph !== root.hostParagraph ||
            typed[0].anchorUnit !== root.anchorUnit
          )
            return fail('AmbiguousFloatingGroupCurveText');
          textCurves.add(id);
        }
        curveIds.add(id);
        curves.push(curve);
        continue;
      }
      const pictures = (content.pictures ?? []).filter(
        (p) =>
          p.section === root.section &&
          p.pictureNode === child.node &&
          p.owner?.anchorNode === root.containerNode,
      );
      const childId = key(root.section, child.node);
      if (pictures.length !== 1 || childIds.has(childId))
        return fail('AmbiguousFloatingPictureGroupChildren');
      childIds.add(childId);
    }
    if (!leaves) return fail('UnsupportedFloatingPictureGroupChildren');
    const estimate = estimateTextboxGroup(
      content.format,
      root.source,
      children,
      rectangles,
      (rect) => textDrawings.get(key(rect.section, rect.drawingNode)),
    );
    if (estimate) estimatedGroupSizes.set(root.source, estimate);
    rectanglesByRoot.set(id, rectangles);
    ellipsesByRoot.set(id, ellipses);
    curvesByRoot.set(id, curves);
    linesByRoot.set(id, lines);
    polygonsByRoot.set(id, polygons);
    anchors.push({
      section: root.section,
      paragraph: root.hostParagraph,
      anchorUnit: root.anchorUnit,
      node: root.containerNode,
    });
  }
  if (
    nestedIds.size + rootIds.size !== containers.length ||
    textDrawings.size !== (content.drawings ?? []).length ||
    ellipseIds.size !== (content.ellipses ?? []).length ||
    curveIds.size !== (content.groupCurves ?? []).length ||
    textCurves.size !== (content.curveTextSources ?? []).length ||
    content.groupCurveOwnerErrors?.length ||
    (content.pictures ?? []).some(
      (p) => p.owner?.anchorNode !== p.pictureNode && !childIds.has(key(p.section, p.pictureNode)),
    )
  )
    return fail('IncompleteFloatingPictureGroupChildren');
  if (estimatedGroupSizes.size) {
    containers = containers.map((item) => {
      const source = estimatedGroupSizes.get(item.source);
      return source ? { ...item, source } : item;
    });
    roots = containers.filter((c) => c.source?.group_context === null);
  }
  const paragraphs = content.paragraphs.filter(
    (p) =>
      !captionKeys.has(key(p.section, p.paragraph)) &&
      !textDrawings.has(key(p.section, p.drawingText?.drawingNode)) &&
      !textCurves.has(key(p.section, p.drawingText?.drawingNode)),
  );
  const paragraphIds = new Set(paragraphs.map((p) => key(p.section, p.paragraph)));
  const view = {
    ...content,
    containers: [],
    drawings: [],
    ellipses: [],
    polygons: (content.polygons ?? []).filter(
      (p) => !polygonIds.has(key(p.section, p.drawingNode)),
    ),
    lines: (content.lines ?? []).filter((line) => !lineIds.has(key(line.section, line.lineNode))),
    groupCurves: [],
    curveTextSources: [],
    paragraphs,
    paragraphFlows: (content.paragraphFlows ?? []).filter((p) =>
      paragraphIds.has(key(p.section, p.paragraph)),
    ),
    rectangles: (content.rectangles ?? []).filter(
      (r) => !rectangleIds.has(key(r.section, r.drawingNode)),
    ),
    pictures: (content.pictures ?? []).filter((p) => !childIds.has(key(p.section, p.pictureNode))),
    floatingDrawingAnchors: [...(content.floatingDrawingAnchors ?? []), ...anchors],
  };
  if (view.pictures.some((p) => p.geometry?.treatAsCharacter !== true || p.caption != null))
    return fail('UnsupportedFloatingGroupBodyPictures');
  const pictureIndex = inlinePictureIndex(view);
  if (pictureIndex.size !== view.pictures.length || [...pictureIndex.values()].some((p) => !p))
    return fail('AmbiguousFloatingGroupBodyPictures');
  const sourceMeasure = pictureTextMeasure(pictureIndex, [], measure);
  const bodyMeasure = measureWithoutAnchors(measure, anchors, sourceMeasure);
  const drawings = roots.map((root) => ({
    section: root.section,
    drawingNode: root.containerNode,
    hostParagraph: root.hostParagraph,
    anchorUnit: root.anchorUnit,
    source: root.source,
  }));
  let initialPapers;
  const markRows = (rows) =>
    rows.map((row) => {
      const owners = roots.filter(
        (root) =>
          [0, 1].includes(root.source.flow.text_wrap) &&
          root.section === row.section &&
          root.hostParagraph === row.paragraph &&
          row.startUnit <= root.anchorUnit &&
          root.anchorUnit < row.endUnit,
      );
      if (owners.length !== 1) return row;
      const reservedGroupRoot = owners[0].containerNode;
      const paper = initialPapers?.get(reservedGroupRoot);
      return {
        ...row,
        reservedGroupRoot,
        ...(paper && paper.pageOrdinal + 1 === row.pageOrdinal
          ? { reservedGroupPaper: paper }
          : {}),
      };
    });
  const resolve = (layout) => {
    const rows = markRows(layout.rows),
      reservations = [],
      placedContainers = [],
      footprints = [],
      captionRows = [],
      textRows = [],
      placedDrawings = [],
      placedEllipses = [],
      placedCurves = [],
      curveWarnings = [];
    for (const root of roots) {
      const drawing = drawings.find(
        (d) => d.section === root.section && d.drawingNode === root.containerNode,
      );
      const reference = drawingPageReference(drawing, paragraphs, rows);
      if (reference.state !== 'selected') return reference;
      const placed = placeGroupedRoot(root.source, reference.boxes, reference.host, {
        section: root.section,
        paragraph: root.hostParagraph,
        unit: root.anchorUnit,
      });
      if (placed.state !== 'placed') return placed;
      const placement = {
        section: root.section,
        containerNode: root.containerNode,
        pageOrdinal: reference.host.pageOrdinal,
        columnOrdinal: reference.host.columnOrdinal,
        rectangle: placed.rectangle,
      };
      const caption = projectFloatingGroupCaption(root, placement, content.paragraphs, measure, {
        maxRows,
      });
      if (caption.state !== 'positioned') return caption;
      const members = [];
      for (const picture of content.pictures.filter(
        (p) => p.section === root.section && p.owner?.anchorNode === root.containerNode,
      )) {
        const child = projectGroupedPicturePage(picture, containers, paragraphs, rows);
        if (child.state !== 'placed' || child.paintLayer === null)
          return fail(child.error ?? 'UnsupportedFloatingGroupPicturePaint');
        const rectangle = pictureVisualBounds(picture, child.rectangle);
        if (!rectangle) return fail('UnsupportedFloatingGroupPictureBounds');
        members.push({
          section: root.section,
          node: picture.pictureNode,
          pageOrdinal: child.pageOrdinal,
          rectangle,
        });
      }
      for (const source of rectanglesByRoot.get(key(root.section, root.containerNode))) {
        const child = projectGroupedRectangle(source, root.source, paragraphs, rows);
        if (child.state !== 'placed') return child;
        if (!drawingShadowSupported(source.source.paint))
          return fail('UnsupportedFloatingGroupRectangleShadow');
        const { x, y, width, height } = child.rectangle;
        let inset = 0;
        if (source.source.stroke?.style !== 0) {
          if (!drawingOutlinePoints(source.source, child.origin))
            return fail('UnsupportedFloatingGroupRectangleOutline');
          inset = hwpUnitPixels(source.source.stroke.width) / 2;
        }
        let left = x - inset,
          top = y - inset,
          right = x + width + inset,
          bottom = y + height + inset;
        const drawing = textDrawings.get(key(root.section, source.drawingNode));
        if (drawing) {
          const columns = drawingColumnContext(drawing, content.paragraphs, content.paragraphFlows);
          if (columns.state !== 'selected') return columns;
          const remaining =
            maxRows - rows.length - textRows.length - captionRows.length - caption.rows.length;
          if (remaining < 1) return fail('FloatingPictureGroupRowLimit');
          const text = layoutGroupedDrawingText(
            drawing,
            root.source,
            content.paragraphs,
            columns.declaration,
            rows,
            measure,
            { maxRows: remaining, overflow: 'extend-last-column' },
          );
          if (text.state !== 'placed') return text;
          const fill = drawingFillPlan(content, drawing);
          if (fill.state === 'unavailable') return fail(fill.error);
          placedDrawings.push({
            section: drawing.section,
            drawingNode: drawing.drawingNode,
            hostParagraph: drawing.hostParagraph,
            anchorUnit: drawing.anchorUnit,
            pageOrdinal: text.pageOrdinal,
            rectangle: text.rectangle,
            ...(text.quad && { quad: text.quad }),
            fill,
          });
          textRows.push(...text.rows);
          const bounds = text.quad ? text.rectangle : text.textBounds;
          left = Math.min(left, bounds.x);
          top = Math.min(top, bounds.y);
          right = Math.max(right, bounds.x + bounds.width);
          bottom = Math.max(bottom, bounds.y + bounds.height);
        }
        members.push({
          section: root.section,
          node: source.drawingNode,
          pageOrdinal: child.pageOrdinal,
          rectangle: { x: left, y: top, width: right - left, height: bottom - top },
        });
      }
      for (const source of ellipsesByRoot.get(key(root.section, root.containerNode))) {
        const child = projectGroupedEllipse(
          root.section,
          source.source,
          root.source,
          paragraphs,
          rows,
        );
        if (child.state !== 'placed') return child;
        if (!ellipsePaintGeometry(child)) return fail('UnsupportedEllipseShearPaint');
        const paintPlan = ellipsePaintPlan(content, source);
        if (paintPlan.state !== 'planned') return fail(paintPlan.error);
        const { x, y, width, height } = child.bounds;
        const inset = paintPlan.strokeEnabled === false ? 0 : paintPlan.lineWidth / 2;
        members.push({
          section: root.section,
          node: child.node,
          pageOrdinal: child.pageOrdinal,
          rectangle: {
            x: x - inset,
            y: y - inset,
            width: width + 2 * inset,
            height: height + 2 * inset,
          },
        });
        placedEllipses.push({ ...child, rootNode: root.containerNode, paintPlan });
      }
      for (const source of curvesByRoot.get(key(root.section, root.containerNode))) {
        const remaining =
          maxRows - rows.length - textRows.length - captionRows.length - caption.rows.length;
        const text =
          source.source.text != null
            ? layoutGroupedCurveText(source, content, rows, measure, { maxRows: remaining })
            : null;
        if (text && text.state !== 'placed') return text;
        const child = text?.projected ?? projectGroupedCurve(source, containers, paragraphs, rows);
        if (child.state !== 'placed') return child;
        const paintPlan = curvePaintPlan(content, source);
        if (paintPlan.state !== 'planned') return fail(paintPlan.error);
        const { x, y, width, height } = child.bounds;
        // Include the renderer's maximum miter join, even for acute corners.
        const inset = paintPlan.strokeEnabled === false ? 0 : paintPlan.lineWidth * 5;
        let left = x - inset,
          top = y - inset,
          right = x + width + inset,
          bottom = y + height + inset;
        if (text) {
          for (const bounds of [text.rectangle, text.textBounds]) {
            left = Math.min(left, bounds.x);
            top = Math.min(top, bounds.y);
            right = Math.max(right, bounds.x + bounds.width);
            bottom = Math.max(bottom, bounds.y + bounds.height);
          }
          textRows.push(...text.rows);
          curveWarnings.push(...text.warnings);
        }
        members.push({
          section: root.section,
          node: child.curveNode,
          pageOrdinal: child.pageOrdinal,
          rectangle: { x: left, y: top, width: right - left, height: bottom - top },
        });
        placedCurves.push({
          ...child,
          paintPlan,
          ...(text ? { frameVerified: text.frameVerified, textRectangle: text.rectangle } : {}),
        });
      }
      const lines = linesByRoot.get(key(root.section, root.containerNode));
      if (lines.length) {
        const layers = previewLineLayers({ ...content, lines }, { ...layout, rows }, layout.width);
        if (layers.unavailable.length || layers.front.length !== lines.length)
          return fail(layers.unavailable[0]?.error ?? 'IncompleteFloatingGroupLine');
        for (const line of layers.front) {
          const footprint = lineCollisionFootprint(line.line, line);
          if (!footprint) return fail('InvalidFloatingGroupLineBounds');
          members.push(footprint);
        }
      }
      const polygons = polygonsByRoot.get(key(root.section, root.containerNode));
      if (polygons.length) {
        const layers = previewRectangleLayers(
          { ...content, rectangles: [], polygons },
          { ...layout, rows },
        );
        if (layers.unavailable.length || layers.front.length !== polygons.length)
          return fail(layers.unavailable[0]?.error ?? 'IncompleteFloatingGroupPolygon');
        for (const item of layers.front) {
          const { x, y, width, height } = item.rectangle;
          const stroke = item.drawing.source.stroke;
          const inset = stroke.style === 0 ? 0 : Math.max(0.5, hwpUnitPixels(stroke.width)) * 5;
          members.push({
            section: root.section,
            node: item.drawing.drawingNode,
            pageOrdinal: item.pageOrdinal,
            rectangle: {
              x: x - inset,
              y: y - inset,
              width: width + 2 * inset,
              height: height + 2 * inset,
            },
          });
        }
      }
      const captions = root.source.has_caption
        ? [
            {
              section: root.section,
              containerNode: root.containerNode,
              captionNode: root.source.caption.caption_node,
              listNode: root.source.caption.list_node,
              pageOrdinal: placement.pageOrdinal,
              rectangle: caption.bounds,
            },
          ]
        : [];
      const nested = projectNestedGroupCaptions(
        root,
        descendantsByRoot.get(key(root.section, root.containerNode)),
        containers,
        placement,
        members,
        content.paragraphs,
        measure,
        maxRows - rows.length - textRows.length - captionRows.length - caption.rows.length,
      );
      if (nested.state !== 'positioned') return nested;
      captions.push(...nested.captions);
      const footprint = groupRootCollisionFootprint(root, containers, placement, members, captions);
      if (footprint.state !== 'collected') return footprint;
      const pages = layout.pages.filter((page) => page.ordinal === placement.pageOrdinal);
      if (
        pages.length !== 1 ||
        pictureFramePaperFit(footprint.footprint.rectangle, pages[0].paper).state !== 'fits'
      )
        return fail('FloatingGroupPageOverflow');
      if ([0, 1].includes(root.source.flow.text_wrap))
        reservations.push({
          section: root.section,
          drawingNode: root.containerNode,
          pageOrdinal: placement.pageOrdinal,
          rectangle: footprint.footprint.rectangle,
          flow: {
            textWrap: root.source.flow.text_wrap,
            textFlow: root.source.flow.text_flow,
            outsideMargins: [0, 0, 0, 0],
          },
        });
      if ([0, 1].includes(root.source.flow.text_wrap)) footprints.push(footprint.footprint);
      placedContainers.push({ ...placement, outerRectangle: footprint.footprint.rectangle });
      captionRows.push(...caption.rows, ...nested.rows);
    }
    initialPapers ??= initialGroupPapers(roots, placedContainers, layout.pages);
    if (wrappedPolygons.length) {
      const polygons = resolveDrawingWrapReservations(
        wrappedPolygons,
        paragraphs,
        layout,
        { ...view, drawings: wrappedPolygons },
        footprints,
      );
      if (polygons.state !== 'reserved') return polygons;
      reservations.push(...polygons.reservations);
    }
    return {
      state: 'reserved',
      reservations,
      placedContainers,
      captionRows,
      textRows,
      placedDrawings,
      placedEllipses,
      placedCurves,
      curveWarnings,
    };
  };
  const body = layoutDrawingWrapBody(
    [...drawings, ...wrappedPolygons],
    paragraphs,
    (options) => layoutBody(view, bodyMeasure, maxRows, options),
    { measure: bodyMeasure, resolveReservations: resolve },
  );
  if (body.state !== 'paginated' || body.limited) return body;
  const placed = resolve(body);
  if (placed.state !== 'reserved') return placed;
  const rows = [...markRows(body.rows), ...placed.captionRows, ...placed.textRows];
  if (rows.length > maxRows) return fail('FloatingPictureGroupRowLimit');
  const anchorsCoverage = tableAnchorCoverage(content, { ...body, rows });
  if (anchorsCoverage.state !== 'covered') return anchorsCoverage;
  const coverage = pageParagraphCoverage(content.paragraphs, [...rows, ...anchorsCoverage.rows]);
  if (coverage.state !== 'complete') return coverage;
  return {
    ...body,
    rows,
    placedContainers: placed.placedContainers,
    placedEllipses: [...(body.placedEllipses ?? []), ...placed.placedEllipses],
    placedCurves: [...(body.placedCurves ?? []), ...placed.placedCurves],
    placedDrawings: [...(body.placedDrawings ?? []), ...placed.placedDrawings],
    ...curveLayoutDiagnostics(body, placed.curveWarnings),
    ...(estimatedGroupSizes.size && {
      estimatedGroupSizes,
      sourceCoverage: 'incomplete',
      unverifiedDrawingSources: [
        ...(body.unverifiedDrawingSources ?? []),
        ...content.containers
          .filter((c) => estimatedGroupSizes.has(c.source))
          .map((c) => ({
            section: c.section,
            containerNode: c.containerNode,
            reason: 'MissingGroupSizeRelations',
          })),
      ],
    }),
    pageLayoutMode: 'floating-picture-groups',
  };
}
