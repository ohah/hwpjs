import { ellipsePaintGeometry } from './ellipse-paint.mjs';
import { linePaintPoints } from './line-paint.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { drawingPathPoints } from './drawing-path-points.mjs';
import { createProjectionPairIndex } from './projection-pair-index.mjs';
import { holdsShape, standsInLine } from './inline-shape-host.mjs';

const uint = (value) => Number.isSafeInteger(value) && value >= 0 && value <= 0xffffffff;
const index = (rows, field) => createProjectionPairIndex(rows ?? [], 'section', field);

export function lineDrawingNode(line, format) {
  return format === 'hwp5' ? line.anchorNode : line.lineNode;
}

export function createDirectStrokeDrawingQuery(content) {
  const h5 = content.format === 'hwp5';
  const roots = h5 ? index(content.hwp5Drawings, 'componentNode') : null;
  const lines = index(
    (content.lines ?? []).map((source) => ({
      section: source.section,
      drawingNode: lineDrawingNode(source, content.format),
      source,
    })),
    'drawingNode',
  );
  const ellipses = index(
    (content.ellipses ?? []).map((item) => ({ ...item, ellipseNode: item.source?.node })),
    'ellipseNode',
  );
  const paragraphs = index(content.paragraphs, 'paragraph');
  return {
    get(section, drawingNode) {
      const line = lines.find(section, drawingNode);
      const ellipse = ellipses.find(section, drawingNode);
      if (line.count + ellipse.count !== 1 || !uint(section) || !uint(drawingNode)) return null;
      const record = line.count ? line.first : ellipse.first;
      const source = record.source;
      const hostParagraph = line.count ? source.paragraph : source.owner?.paragraph - 1;
      const anchorUnit = line.count ? source.anchorUnit : source.owner?.anchor_unit;
      const inLine = standsInLine(
        line.count ? source.placement?.geometry : source.common?.geometry,
      );
      if (
        !uint(hostParagraph) ||
        !uint(anchorUnit) ||
        (line.count
          ? source.anchorNode !== drawingNode ||
            source.groupContext != null ||
            !['located', 'reference_located'].includes(source.state) ||
            !!source.error ||
            (!inLine && source.placement?.flow?.textWrap !== 3)
          : source.owner?.anchor_node !== drawingNode ||
            source.sourceOnly !== true ||
            source.common?.group_context !== null ||
            (!inLine && source.common?.flow?.text_wrap !== 3) ||
            (h5
              ? source.hwp5?.paintPlan?.state !== 'planned'
              : source.geometry?.has_arc_properties !== '0' ||
                source.geometry?.arc_type !== 'NORMAL'))
      )
        return null;
      if (h5 && line.count) {
        const root = roots.find(section, drawingNode);
        const raw = source.rawSource;
        if (
          root.count !== 1 ||
          root.first.hostParagraph !== hostParagraph ||
          root.first.anchorUnit !== anchorUnit ||
          root.first.source?.kind_id !== 0x246c696e ||
          !uint(root.first.controlNode) ||
          root.first.controlNode >= drawingNode ||
          source.state !== 'located' ||
          !uint(source.lineNode) ||
          source.lineNode <= drawingNode ||
          raw?.line_node !== source.lineNode ||
          raw.component_node !== drawingNode ||
          raw.owner_node !== root.first.controlNode
        )
          return null;
      }
      const host = paragraphs.find(section, hostParagraph);
      if (host.count !== 1 || !holdsShape(host.first, anchorUnit, inLine)) return null;
      return {
        row: {
          section,
          drawingNode,
          hostParagraph,
          anchorUnit,
          source,
          primitive: line.count ? 'line' : 'ellipse',
        },
        geometry: null,
        activationSafe: true,
        readText: () => ({ state: 'unavailable' }),
      };
    },
  };
}

function segmentContains(points, x, y, tolerance) {
  const [[ax, ay], [bx, by]] = points;
  const dx = bx - ax,
    dy = by - ay;
  const squared = dx * dx + dy * dy;
  if (!(squared > 0) || !Number.isFinite(squared)) return false;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / squared));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy) <= tolerance;
}

export function paintedPolygonSelectionFrame(item, row, filled, outlined) {
  if (
    (row?.source?.hwpxPolygon !== true && row?.source?.hwp5Polygon !== true) ||
    row.source !== item.drawing.source ||
    (!filled && !outlined)
  )
    return null;
  const source = row.source;
  const points = drawingPathPoints(source, item.origin);
  if (!points) return null;
  const close = filled || source.polygon_closed;
  const halfWidth = outlined ? Math.max(0.5, hwpUnitPixels(source.stroke.width)) / 2 : 0;
  return {
    drawing: row,
    source,
    rectangle: item.rectangle,
    polygonBehind: source.flow?.text_wrap === 2,
    ...(filled && {
      inside(x, y) {
        // Same even-odd reading of the outline as Canvas uses for one closed path.
        let odd = false;
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [ax, ay] = points[i],
            [bx, by] = points[j];
          if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
        }
        return odd;
      },
    }),
    hit(x, y, tolerance) {
      for (let i = 1; i < points.length; i++)
        if (segmentContains([points[i - 1], points[i]], x, y, tolerance + halfWidth)) return true;
      return close && segmentContains([points.at(-1), points[0]], x, y, tolerance + halfWidth);
    },
  };
}

export function paintedGroupedPolygonFrame(item, filled, outlined) {
  const source = item.drawing.source;
  if (!source.group_context || typeof source.polygon_closed !== 'boolean') return null;
  const open = !source.polygon_closed;
  // A clipped fill may close visually, but it cannot certify an open source stroke.
  if (open && outlined !== true) return null;
  const polygon = paintedPolygonSelectionFrame(item, item.drawing, open ? false : filled, outlined);
  return polygon ? { ...item, hit: polygon.hit, inside: polygon.inside } : null;
}

export function paintedLineSelectionFrame(item, row) {
  if (row?.primitive !== 'line' || row.source !== item.line) return null;
  const geometry = paintedLineHitGeometry(item);
  return geometry ? { drawing: row, source: row.source, ...geometry } : null;
}

export function paintedLineHitGeometry(item) {
  const { line, origin } = item;
  const reference = line.state === 'reference_located' ? line.referencePlan : null;
  const points = reference
    ? reference.endpoints.map(([x, y]) => [origin.x + x, origin.y + y])
    : linePaintPoints(line, origin);
  if (!points || Math.hypot(points[1][0] - points[0][0], points[1][1] - points[0][1]) <= 0)
    return null;
  const halfWidth = (reference?.strokeWidth ?? hwpUnitPixels(line.stroke.width)) / 2;
  const extent = Math.max(halfWidth, 1);
  const [[ax, ay], [bx, by]] = points;
  return {
    rectangle: {
      x: Math.min(ax, bx) - extent,
      y: Math.min(ay, by) - extent,
      width: Math.abs(bx - ax) + 2 * extent,
      height: Math.abs(by - ay) + 2 * extent,
    },
    hit: (x, y, tolerance) => segmentContains(points, x, y, tolerance + halfWidth),
  };
}

export function paintedEllipseSelectionFrame(item, row) {
  if (
    row?.primitive !== 'ellipse' ||
    row.source.node !== item.node ||
    row.hostParagraph !== item.paragraph ||
    row.anchorUnit !== item.anchorUnit
  )
    return null;
  const geometry = paintedEllipseHitGeometry(item);
  return geometry ? { drawing: row, source: row.source, ...geometry } : null;
}

export function paintedEllipseHitGeometry(item) {
  if (
    item.paintPlan?.state !== 'planned' ||
    (item.paintPlan.strokeEnabled === false && item.paintPlan.fill.state !== 'solid')
  )
    return null;
  const shape = ellipsePaintGeometry(item);
  if (!shape) return null;
  const { center, rx, ry, rotation } = shape;
  const cos = Math.cos(rotation),
    sin = Math.sin(rotation);
  const halfWidth = item.paintPlan.strokeEnabled === false ? 0 : item.paintPlan.lineWidth / 2;
  return {
    rectangle: item.bounds,
    ...(item.paintPlan.fill.state === 'solid' && {
      inside(x, y) {
        const dx = x - center[0],
          dy = y - center[1];
        return ((dx * cos + dy * sin) / rx) ** 2 + ((-dx * sin + dy * cos) / ry) ** 2 < 1;
      },
    }),
    hit(x, y, tolerance) {
      const dx = x - center[0],
        dy = y - center[1];
      const ax = dx * cos + dy * sin,
        ay = -dx * sin + dy * cos;
      if (ax === 0 && ay === 0) return false;
      // Use a point on the actual transformed ellipse, never its bounding frame.
      const angle = Math.atan2(ay / ry, ax / rx);
      return (
        Math.hypot(ax - rx * Math.cos(angle), ay - ry * Math.sin(angle)) <= tolerance + halfWidth
      );
    },
  };
}
