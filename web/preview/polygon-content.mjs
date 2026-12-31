import { affinePoint, hwpRenderingMatrix } from './affine-point-geometry.mjs';
import { knownTurn } from './drawing-rotated-geometry.mjs';
import { knownWrap } from './outline-wrap.mjs';

function projectedPolygon(paragraph, value) {
  const { flow } = value.common,
    source = { ...value.common, flow: { ...flow, text_wrap: knownWrap(flow.text_wrap) } };
  const rendering = source.rendering;
  const wrap = source.flow.text_wrap;
  const group = source.group_context;
  const inline = group === null && source.geometry.treat_as_character === true;
  const wrapped = group === null && (wrap === 0 || wrap === 1);
  if (
    wrapped &&
    (source.geometry.width_relative !== 4 ||
      source.geometry.height_relative !== 2 ||
      typeof source.position.flags[2] !== 'boolean' ||
      (source.position.flags[1] !== false &&
        !(
          source.position.flags[1] === true &&
          wrap === 0 &&
          source.position.relations?.[0] === 2
        )) ||
      !(wrap === 0 ? [0, 1, 2, 3].includes(source.flow.text_flow) : source.flow.text_flow === 0))
  )
    return null;
  const segment =
    group?.depth === 1 &&
    group.root_anchor === group.parent_container &&
    value.points.length === 2 &&
    value.end_cap === 'FLAT' &&
    value.curved === false &&
    source.stroke_style === 1 &&
    source.stroke?.style === 1 &&
    source.stroke.width > 0 &&
    source.stroke_error === null &&
    source.paint?.shadow_type === 0;
  if (
    value.has_owned_content ||
    paragraph.clipped ||
    paragraph.text?.[value.owner.anchor_unit] !== '\ufffc' ||
    (group === null
      ? value.owner.anchor_node !== value.node ||
        source.position.flags[0] !== false ||
        typeof source.geometry.treat_as_character !== 'boolean'
      : value.owner.anchor_node !== group?.root_anchor) ||
    ![0, 1, 2, 3].includes(wrap) ||
    rendering.matrix_error !== null ||
    !knownTurn(rendering) ||
    // Two points make a line, which has nothing to fill.
    value.points.length <
      (segment || (group === null && !inline && source.paint?.fill_node === null) ? 2 : 3) ||
    value.points.some(({ x, y }) => x === null || y === null)
  )
    return null;
  const matrix = hwpRenderingMatrix(rendering.matrix);
  if (!matrix) return null;
  const points = value.points.map(({ x, y }) => affinePoint(matrix, [x, y]));
  if (points.some((point) => point === null)) return null;
  if (
    wrapped &&
    // The line of a curve can go past the box of its points.
    !value.anchors?.some(([, , smooth]) => smooth) &&
    points.some(
      ([x, y]) => x < 0 || y < 0 || x > source.geometry.width || y > source.geometry.height,
    )
  )
    return null;
  const first = value.points[0],
    last = value.points.at(-1);
  const closed = first.x === last.x && first.y === last.y;
  if (segment && (closed || (points[0][0] === points[1][0] && points[0][1] === points[1][1])))
    return null;
  if (group && closed && points.length < 4) return null;
  const cap = value.end_cap === 'ROUND' ? 'round' : value.end_cap === 'SQUARE' ? 'square' : 'butt';
  return {
    ...source,
    stroke: source.stroke_style === 0 ? { style: 0 } : source.stroke,
    rendering_polygon: points,
    ...(inline && { rendering_corners: boxCorners(source.geometry) }),
    polygon_closed: closed,
    text_wrap: source.flow.text_wrap,
    affect_line_spacing: false,
    hwpxPolygon: true,
    ...(flow.text_wrap === 5 && { paperFormWrap: true }),
    anchors: value.anchors ?? null,
    curved: value.curved === true,
    polygon_line_cap: cap,
  };
}

const boxCorners = ({ width, height }) => [
  [0, 0],
  [width, 0],
  [width, height],
  [0, height],
];

/**
 * Attach polygons with an exact current non-text-bearing anchor. One that stands in a line of the
 * text takes the room of its box there like a rectangle, so it joins the rectangles.
 */
export function attachHwpxPolygons(editor, content) {
  content.polygons = [];
  content.polygonSourceErrors = [];
  if (content.rectangles)
    content.rectangles = content.rectangles.filter((row) => row.source?.hwpxPolygon !== true);
  const sections = new Map();
  for (const paragraph of content.paragraphs) {
    delete paragraph.floatingPolygonUnits;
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
        // One in front of the text or behind it takes no room in the line of its anchor.
        if (
          source.group_context === null &&
          source.geometry.treat_as_character === false &&
          [2, 3].includes(source.text_wrap)
        )
          (paragraph.floatingPolygonUnits ??= []).push(value.owner.anchor_unit);
        const rows = source.geometry.treat_as_character
          ? (content.rectangles ??= [])
          : content.polygons;
        rows.push({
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
