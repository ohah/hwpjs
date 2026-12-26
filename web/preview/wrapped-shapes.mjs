import { affinePoint, hwpRenderingMatrix } from './affine-point-geometry.mjs';

const STEPS = 64;
const quarter = (center, radius, from) =>
  Array.from({ length: 9 }, (_, step) => {
    const angle = ((from + step / 8) * Math.PI) / 2;
    return [center[0] + radius[0] * Math.cos(angle), center[1] + radius[1] * Math.sin(angle)];
  });

/** The line around an ellipse, or null for a part of one. */
function ellipseLine(source) {
  const { geometry, common } = source;
  const { width, height } = common.component_sizes?.original ?? {};
  if (Number(geometry?.has_arc_properties ?? 0) || !(width > 0) || !(height > 0)) return null;
  const points = Array.from({ length: STEPS }, (_, step) => {
    const angle = (step / STEPS) * 2 * Math.PI;
    return [(width / 2) * (1 + Math.cos(angle)), (height / 2) * (1 + Math.sin(angle))];
  });
  return [...points, points[0]];
}
function rectangleLine({ rectangle, rectangle_ratio: ratio = 0 }) {
  const points = rectangle?.points;
  if (points?.length !== 4) return null;
  const [[left, top], , [right, bottom]] = points;
  if (!(ratio > 0) || points[1][1] !== top || points[3][0] !== left) return [...points, points[0]];
  const radius = (Math.min(right - left, bottom - top) * Math.min(ratio, 50)) / 100;
  const line = [
    ...quarter([right - radius, bottom - radius], [radius, radius], 0),
    ...quarter([left + radius, bottom - radius], [radius, radius], 1),
    ...quarter([left + radius, top + radius], [radius, radius], 2),
    ...quarter([right - radius, top + radius], [radius, radius], 3),
  ];
  return [...line, line[0]];
}

/**
 * A shape without text that the lines of the text go around lies on the page as the polygon of the
 * points on its line, which the page can place among them. An ellipse behind the text does too.
 */
export function attachWrappedShapes(content) {
  if (content.format !== 'hwpx') return content;
  const paragraphs = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row]),
  );
  // A text box stands in this list too.
  const texts = new Set(content.drawings?.map((row) => `${row.section}:${row.drawingNode}`));
  const move = (key, wraps, read) => {
    const kept = [];
    for (const row of content[key] ?? []) {
      const shape = read(row);
      const own = shape?.common;
      const host = shape && paragraphs.get(`${row.section}:${shape.paragraph}`);
      const matrix = own && hwpRenderingMatrix(own.rendering?.matrix ?? []);
      const line =
        host &&
        matrix &&
        own.group_context === null &&
        own.geometry.treat_as_character === false &&
        own.geometry.width_relative === 4 &&
        own.geometry.height_relative === 2 &&
        wraps.includes(own.flow.text_wrap) &&
        !host.tableCell &&
        !host.drawingText &&
        !host.drawingCaption &&
        !host.clipped &&
        host.text[shape.unit] === '\ufffc' &&
        shape.line()?.map((point) => affinePoint(matrix, point));
      if (!line || line.some((point) => point === null)) {
        kept.push(row);
        continue;
      }
      const wrap = own.flow.text_wrap;
      const { width, height } = own.geometry;
      if (wrap === 2) (host.floatingPolygonUnits ??= []).push(shape.unit);
      (content.polygons ??= []).push({
        section: row.section,
        drawingNode: shape.node,
        hostParagraph: shape.paragraph,
        anchorUnit: shape.unit,
        anchorNode: shape.node,
        source: {
          ...own,
          stroke: own.stroke_style === 0 ? { style: 0 } : own.stroke,
          // Rounding must not let the line leave its box.
          rendering_polygon: line.map(([x, y]) => [
            Math.min(width, Math.max(0, x)),
            Math.min(height, Math.max(0, y)),
          ]),
          polygon_closed: true,
          text_wrap: wrap,
          affect_line_spacing: false,
          hwpxPolygon: true,
          wrappedShape: key,
          polygon_line_cap: 'butt',
        },
      });
    }
    if (content[key]) content[key] = kept;
  };
  move('ellipses', [0, 1, 2], ({ source }) => ({
    node: source?.node,
    paragraph: source?.owner?.paragraph - 1,
    unit: source?.owner?.anchor_unit,
    common: source?.common,
    line: () => ellipseLine(source),
  }));
  move('rectangles', [0, 1], (row) =>
    !texts.has(`${row.section}:${row.drawingNode}`) && row.source?.hwpxPolygon !== true
      ? {
          node: row.drawingNode,
          paragraph: row.hostParagraph,
          unit: row.anchorUnit,
          common: row.source,
          line: () => rectangleLine(row.source),
        }
      : null,
  );
  return content;
}
