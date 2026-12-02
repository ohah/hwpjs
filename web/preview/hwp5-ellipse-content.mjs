import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { strokeDashPattern } from './stroke-dash-pattern.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';

const ellipseKind = 0x24656c6c;

export function attachHwp5Ellipses(editor, content) {
  if (typeof editor?.drawingEllipsePoints !== 'function') return content;
  const roots = content.hwp5Drawings ?? [];
  const standalone = roots.filter((row) => row.source.kind_id === ellipseKind);
  const groups =
    content.hwp5GroupGeometry?.state === 'projected'
      ? content.hwp5GroupGeometry.ellipseBindings
      : [];
  if (!standalone.length && !groups?.length) return content;
  content.ellipses = [];
  for (const section of new Set([...standalone, ...(groups ?? [])].map((row) => row.section))) {
    let points;
    try {
      points = editor.drawingEllipsePoints(section);
    } catch {
      // Optional on older runtimes. Unprojected roots still count toward incomplete coverage.
      continue;
    }
    for (const root of standalone.filter((row) => row.section === section)) {
      const source = projectHwp5Ellipse(content, root, points);
      if (source) content.ellipses.push({ section, source });
    }
    for (const group of (groups ?? []).filter((row) => row.section === section)) {
      const matches = roots.filter(
        (root) => root.section === section && root.componentNode === group.rootAnchor,
      );
      if (matches.length !== 1) continue;
      const [root] = matches;
      const source = projectHwp5Ellipse(content, root, points, group);
      if (source) content.ellipses.push({ section, source });
    }
  }
  return content;
}

function projectHwp5Ellipse(content, root, points, group = null) {
  const { section, controlNode, hostParagraph, anchorUnit, anchor, source } = root;
  const componentNode = group?.ellipseNode ?? root.componentNode,
    ownerNode = group?.parentContainer ?? controlNode;
  if (
    group &&
    (group.rootAnchor !== root.componentNode ||
      root.source.kind_id !== 0x24636f6e ||
      group.hostParagraph !== hostParagraph ||
      group.anchorUnit !== anchorUnit)
  )
    return null;
  const components = (content.hwp5DrawingComponents ?? []).filter(
    (row) => row.section === section && row.component_node === componentNode,
  );
  const styles = (content.hwp5DrawingStyles ?? []).filter(
    (row) => row.section === section && row.component_node === componentNode,
  );
  const hosts = content.paragraphs.filter(
    (row) => row.section === section && row.paragraph === hostParagraph,
  );
  const flows = (content.currentParagraphFlows ?? []).filter(
    (row) => row.section === section && row.paragraph === hostParagraph,
  );
  const observed = points.filter((row) => row.component_node === componentNode);
  if (
    components.length !== 1 ||
    styles.length !== 1 ||
    hosts.length !== 1 ||
    flows.length !== 1 ||
    observed.length !== 1
  )
    return null;
  const [component] = components,
    [style] = styles,
    [host] = hosts,
    [flow] = flows,
    [raw] = observed;
  if (
    component.owner_node !== ownerNode ||
    component.kind_id !== ellipseKind ||
    component.second_id !== (group ? null : ellipseKind) ||
    (!group && component.group_count !== 0) ||
    source.control_node !== controlNode ||
    source.component_node !== root.componentNode ||
    style.owner_node !== ownerNode ||
    raw.owner_node !== ownerNode ||
    raw.ellipse_node <= componentNode ||
    anchor?.control_node !== controlNode ||
    anchor.component_node !== root.componentNode ||
    anchor.paragraph !== hostParagraph ||
    flow.source_node !== source.paragraph_node ||
    flow.top_level !== true ||
    flow.host !== 'body' ||
    host.clipped ||
    host.text?.[anchorUnit] !== '\ufffc'
  )
    return null;
  let common;
  try {
    if (
      sourceDisplayPosition(anchor.current_unit, host.sourceOffsets, host.text.length) !==
        anchorUnit ||
      sourceDisplayPosition(anchor.current_unit + 8, host.sourceOffsets, host.text.length) !==
        anchorUnit + 1
    )
      return null;
    common = hwp5DrawingGeometry(source);
  } catch {
    return null;
  }
  if (
    common.geometry.treat_as_character ||
    common.affect_line_spacing ||
    common.has_caption ||
    ![2, 3].includes(common.flow.text_wrap) ||
    (content.hwp5DrawingBodies ?? []).some(
      (body) =>
        body.section === section &&
        body.controlNode === controlNode &&
        (!group || body.ownerNode === componentNode),
    )
  )
    return null;
  const plan = hwp5DrawingPaintPlan(style);
  if (
    plan.state !== 'planned' ||
    style.metadata?.shadow_alpha ||
    !['none', 'solid'].includes(plan.fill.state)
  )
    return null;
  const { stroke, fill } = plan;
  const dash = strokeDashPattern(stroke.style);
  if (stroke.style === 0 ? fill.state !== 'solid' : !dash) return null;
  const paintPlan =
    stroke.style === 0
      ? { state: 'planned', fill, strokeEnabled: false }
      : {
          state: 'planned',
          fill,
          strokeEnabled: true,
          strokeColor: `#${stroke.color.toString(16).padStart(6, '0')}`,
          lineWidth: Math.max(0.5, hwpUnitPixels(stroke.width)),
          dash,
        };
  return {
    node: componentNode,
    sourceOnly: true,
    owner: {
      paragraph: hostParagraph + 1,
      anchor_node: root.componentNode,
      anchor_unit: anchorUnit,
    },
    common: {
      ...common,
      group_context: group
        ? { parent_container: ownerNode, root_anchor: root.componentNode, depth: group.depth }
        : null,
    },
    hwp5: { points: raw.points, paintPlan },
  };
}
