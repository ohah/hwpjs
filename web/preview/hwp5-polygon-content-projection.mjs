import { hwp5PolygonPathSource } from './hwp5-polygon-path-source.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { inlineShapeBox } from './inline-shape-box.mjs';

export function projectHwp5PolygonRoots(content, roots) {
  const fail = (error) => ({ state: 'unavailable', error });
  try {
    const rootKeys = new Set(roots.map((row) => `${row.section}:${row.componentNode}`));
    if (rootKeys.size !== roots.length) return fail('AmbiguousHwp5PolygonRoot');
    const polygons = (content.polygons ?? []).filter(
      (row) => !rootKeys.has(`${row.section}:${row.drawingNode}`),
    );
    const rectangles = (content.rectangles ?? []).filter(
      (row) => !rootKeys.has(`${row.section}:${row.drawingNode}`),
    );
    const anchors = new Map();
    for (const root of roots) {
      const hosts = content.paragraphs.filter(
        (row) => row.section === root.section && row.paragraph === root.hostParagraph,
      );
      if (
        hosts.length !== 1 ||
        hosts[0].clipped ||
        // Only a line of the text gives a place in a cell or in a box.
        ((hosts[0].tableCell || hosts[0].drawingText) &&
          !inlineShapeBox(hwp5DrawingGeometry(root.source))) ||
        root.source.control_node !== root.controlNode ||
        root.source.component_node !== root.componentNode ||
        root.anchor?.control_node !== root.controlNode ||
        root.anchor.component_node !== root.componentNode ||
        root.anchor.paragraph !== root.hostParagraph ||
        hosts[0].text?.[root.anchorUnit] !== '\ufffc' ||
        (content.hwp5DrawingBodies ?? []).some(
          (body) => body.section === root.section && body.controlNode === root.controlNode,
        )
      )
        return fail('UnsupportedHwp5PolygonAnchor');
      const rows = (content.hwp5PolygonPoints ?? []).filter(
        (row) => row.section === root.section && row.component_node === root.componentNode,
      );
      const locals = (content.hwp5DrawingLocalTransforms ?? []).filter(
        (row) => row.section === root.section && row.component_node === root.componentNode,
      );
      const styles = (content.hwp5DrawingStyles ?? []).filter(
        (row) =>
          row.section === root.section &&
          row.component_node === root.componentNode &&
          row.owner_node === root.controlNode,
      );
      if (
        rows.length !== 1 ||
        locals.length !== 1 ||
        locals[0].owner_node !== root.controlNode ||
        styles.length !== 1
      )
        return fail('MissingHwp5GroupedPolygonSource');
      const path = hwp5PolygonPathSource(rows[0]);
      if (path.state !== 'planned') return path;
      const matrix = locals[0].matrix;
      if (
        // The writer stores rotateimage in bit 19. The projected points already include
        // the local transform, so this flag alone supplies neither a flip nor a rotation.
        (root.source.component_attributes & ~(3 | (1 << 19))) !== 0 ||
        !Array.isArray(matrix) ||
        matrix.length !== 6 ||
        !Array.from(matrix).every(Number.isFinite) ||
        (root.source.rotation_angle === 0 &&
          (root.source.component_attributes & 3) === 0 &&
          (matrix[0] <= 0 || matrix[4] <= 0 || matrix[1] !== 0 || matrix[3] !== 0))
      )
        return fail('UnsupportedHwp5GroupedPolygonTransform');
      const source = hwp5DrawingGeometry(root.source),
        { width, height } = source.geometry,
        inline = source.geometry.treat_as_character === true;
      if (
        source.has_caption ||
        source.affect_line_spacing ||
        (!inline && ![0, 1, 2, 3].includes(source.text_wrap)) ||
        // The line of a curve can go past the box of its points.
        (!rows[0].anchors?.some(([, , smooth]) => smooth) &&
          rows[0].points.some(([x, y]) => x < -1 || y < -1 || x > width + 1 || y > height + 1))
      )
        return fail('UnsupportedHwp5GroupedPolygonFlow');
      // Closed polygons have no exposed line caps. Keep a stored width of zero
      // so Canvas gives the outline the same minimum width as its HWPX source.
      const style = structuredClone(styles[0]);
      const points = path.source.rendering_polygon;
      style.closedPolygon =
        root.source.kind_id === 0x24706f6c &&
        path.source.polygon_closed &&
        points.length >= 4 &&
        points[0].every((value, i) => value === points.at(-1)[i]);
      const paint = hwp5DrawingPaintPlan(style);
      if (paint.state !== 'planned') return paint;
      if (path.source.rendering_polygon.length === 2 && paint.fill.state !== 'none')
        return fail('UnsupportedHwp5PolylineFill');
      Object.assign(source, path.source, {
        group_context: null,
        hwp5Polygon: true,
        // The page finds room for one among the lines of the text as it does in HWPX.
        ...(!inline && source.text_wrap < 2 && { hwpxPolygon: true }),
        anchors: rows[0].anchors ?? null,
        curved: root.source.kind_id === 0x24637572,
        text: null,
        caption: null,
        rendering: {
          matrix: [...matrix],
          angle: root.source.rotation_angle,
          flip: [1, 2].map((bit) => (root.source.component_attributes & bit) !== 0),
          reverse: null,
          unknown_component_attributes: 0,
        },
        rendering_corners: [
          [0, 0],
          [width, 0],
          [width, height],
          [0, height],
        ],
        stroke: paint.stroke,
        paint: paint.paint,
      });
      const host = hosts[0];
      if (!inline && source.text_wrap > 1) {
        let units = anchors.get(host);
        if (!units) anchors.set(host, (units = new Set()));
        if (units.has(root.anchorUnit)) return fail('AmbiguousHwp5PolygonAnchor');
        units.add(root.anchorUnit);
      }
      // One in a line of the text takes the room of its box there, like a rectangle.
      (inline ? rectangles : polygons).push({
        section: root.section,
        drawingNode: root.componentNode,
        controlNode: root.controlNode,
        hostParagraph: root.hostParagraph,
        anchorUnit: root.anchorUnit,
        anchorNode: root.componentNode,
        source,
        hwp5Style: style,
      });
    }
    const paragraphs = content.paragraphs.map((paragraph) => {
      const units = anchors.get(paragraph);
      return units
        ? {
            ...paragraph,
            floatingPolygonUnits: [
              ...new Set([...(paragraph.floatingPolygonUnits ?? []), ...units]),
            ],
          }
        : paragraph;
    });
    return {
      state: 'projected',
      content: {
        ...content,
        paragraphs,
        polygons,
        ...((rectangles.length > 0 || content.rectangles) && { rectangles }),
      },
    };
  } catch (error) {
    return fail(error.message);
  }
}
