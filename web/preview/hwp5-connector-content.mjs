import { hwp5StrokeDisplay } from './hwp5-stroke-display.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { connectorPaintPlan } from './connector-reference-content.mjs';

const connector = 0x24636f6c;
function placedSource(content, section, path, parts) {
  const component = parts.get(path.component_node);
  if (
    !component ||
    component.kind_id !== connector ||
    component.owner_node !== path.owner_node ||
    component.attributes !== 0x80000 ||
    component.rotation_angle !== 0 ||
    component.matrix_pairs !== component.group_count + 1 ||
    component.extra_bytes !== 43
  )
    return null;
  let anchor = component;
  // The component index has been validated. Still bound this walk to the stated ancestry.
  for (let depth = component.group_count; depth > 0; depth--) {
    if (anchor.second_id !== null) return null;
    anchor = parts.get(anchor.owner_node);
    if (anchor?.kind_id !== 0x24636f6e || anchor.group_count !== depth - 1) return null;
  }
  const roots = content.hwp5Drawings.filter(
    (d) => d.section === section && d.componentNode === anchor.component_node,
  );
  const [root] = roots;
  if (
    roots.length !== 1 ||
    anchor.second_id !== anchor.kind_id ||
    anchor.owner_node !== root.controlNode ||
    root.source.kind_id !== anchor.kind_id ||
    root.source.component_node !== root.componentNode ||
    root.source.control_node !== root.controlNode
  )
    return null;
  const hosts = content.paragraphs.filter(
    (p) => p.section === section && p.paragraph === root.hostParagraph,
  );
  if (hosts.length !== 1 || hosts[0].clipped || hosts[0].text[root.anchorUnit] !== '\ufffc')
    return null;
  const source = hwp5DrawingGeometry(root.source);
  const g = source.geometry;
  if (source.has_caption || (anchor === component && root.source.flags !== 0x046a4000)) return null;
  const { border, connector_node: node } = path;
  const stroke = hwp5StrokeDisplay(border);
  if (!stroke || border.outline !== 0 || ![0xc1010041, 0xc0010041].includes(border.attributes.raw))
    return null;
  const points = path.points.filter((p) => p !== null);
  const endpoints = [points[0], points.at(-1)];
  const referencePlan = connectorPaintPlan(node, points, {
    sourceOnly: true,
    node,
    attributes: {
      style: 'SOLID',
      endCap: 'FLAT',
      outlineStyle: 'NORMAL',
      alpha: '0',
      color: '#' + stroke.color.toString(16).padStart(6, '0'),
      width: String(stroke.width),
      headStyle: 'NORMAL',
      tailStyle: 'ARROW',
      tailSz: 'SMALL_SMALL',
      tailfill: '1',
    },
  });
  if (referencePlan.state !== 'planned') return null;
  return {
    section,
    lineNode: node,
    connectorNode: node,
    anchorNode: component.component_node,
    paragraph: root.hostParagraph,
    anchorUnit: root.anchorUnit,
    endpoints,
    ...(anchor !== component && {
      groupContext: { rootAnchor: root.componentNode, parentContainer: component.owner_node },
    }),
    referencePlan,
    stroke,
    state: 'reference_located',
    error: null,
    placementError: null,
    placement: {
      geometry: {
        width: g.width,
        height: g.height,
        widthRelative: g.width_relative,
        heightRelative: g.height_relative,
        treatAsCharacter: g.treat_as_character,
        horizontalOffset: g.horizontal_offset,
        verticalOffset: g.vertical_offset,
      },
      position: source.position,
      flow: {
        textWrap: source.text_wrap,
        zOrder: source.z_order,
        outsideMargins: [...source.out_margin],
      },
    },
  };
}

export function attachHwp5Connectors(editor, content) {
  const rows = content.hwp5DrawingComponents ?? [];
  const sections = new Set(rows.filter((c) => c.kind_id === connector).map((c) => c.section));
  // Plain text snapshots keep their existing shape for incremental edits.
  if (!sections.size) return content;
  content.connectorErrors = [];
  for (const section of sections) {
    try {
      if (typeof editor.drawingConnectorPaths !== 'function')
        throw Error('Hwp5DrawingConnectorPathsAbiUnavailable');
      const selected = rows.filter((r) => r.section === section);
      const parts = new Map(selected.map((r) => [r.component_node, r]));
      if (
        parts.size !== selected.length ||
        content.hwp5DrawingComponentErrors?.some((r) => r.section === section)
      )
        throw Error('AmbiguousHwp5ConnectorOwner');
      const paths = editor.drawingConnectorPaths(section);
      const lines = paths
        .map((path) => placedSource(content, section, path, parts))
        .filter(Boolean);
      if (lines.length !== selected.filter((r) => r.kind_id === connector).length)
        content.connectorErrors.push({ section, error: 'UnsupportedHwp5Connector' });
      content.lines.push(...lines);
    } catch (e) {
      content.connectorErrors.push({ section, error: e.message });
    }
  }
  return content;
}
