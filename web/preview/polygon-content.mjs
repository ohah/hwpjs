import { affinePoint, hwpRenderingMatrix } from './affine-point-geometry.mjs';

function projectedPolygon(paragraph, value) {
  const source = value.common;
  const rendering = source.rendering;
  if (
    value.has_owned_content ||
    paragraph.clipped ||
    paragraph.text?.[value.owner.anchor_unit] !== '\ufffc' ||
    value.owner.anchor_node !== value.node ||
    source.group_context !== null ||
    source.position.flags[0] !== false ||
    source.geometry.treat_as_character !== false ||
    ![2, 3].includes(source.flow.text_wrap) ||
    rendering.matrix_error !== null ||
    rendering.angle !== 0 ||
    rendering.reverse !== null ||
    !rendering.flip.every((flip) => flip === false) ||
    value.points.length < 3 ||
    value.points.some(({ x, y }) => x === null || y === null)
  )
    return null;
  const matrix = hwpRenderingMatrix(rendering.matrix);
  if (!matrix) return null;
  const points = value.points.map(({ x, y }) => affinePoint(matrix, [x, y]));
  if (points.some((point) => point === null)) return null;
  const first = value.points[0],
    last = value.points.at(-1);
  const cap = value.end_cap === 'ROUND' ? 'round' : value.end_cap === 'SQUARE' ? 'square' : 'butt';
  return {
    ...source,
    stroke: source.stroke_style === 0 ? { style: 0 } : source.stroke,
    rendering_polygon: points,
    polygon_closed: first.x === last.x && first.y === last.y,
    text_wrap: source.flow.text_wrap,
    affect_line_spacing: false,
    hwpxPolygon: true,
    polygon_line_cap: cap,
  };
}

/** Attach polygons with an exact current non-text-bearing floating anchor. */
export function attachHwpxPolygons(editor, content) {
  content.polygons = [];
  content.polygonSourceErrors = [];
  const sections = new Map();
  for (const paragraph of content.paragraphs) {
    if (!sections.has(paragraph.section)) sections.set(paragraph.section, new Map());
    const table = sections.get(paragraph.section);
    table.set(paragraph.paragraph, table.has(paragraph.paragraph) ? null : paragraph);
  }
  for (const [section, paragraphs] of sections) {
    try {
      for (const value of editor.polygonSources(section)) {
        const hostParagraph = value.owner.paragraph - 1;
        const paragraph = paragraphs.get(hostParagraph);
        if (paragraph === undefined && content.window) continue;
        const source = paragraph && projectedPolygon(paragraph, value);
        if (!source) {
          content.polygonSourceErrors.push({
            section,
            drawingNode: value.node,
            error: 'UnsupportedPolygonDisplaySource',
          });
          continue;
        }
        content.polygons.push({
          section,
          drawingNode: value.node,
          hostParagraph,
          anchorUnit: value.owner.anchor_unit,
          anchorNode: value.owner.anchor_node,
          source,
        });
      }
    } catch (error) {
      content.polygonSourceErrors.push({ section, error: error.message });
    }
  }
  return content;
}
