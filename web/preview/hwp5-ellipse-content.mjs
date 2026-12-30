import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { colorrefCss } from './colorref-css.mjs';
import { hwp5DrawingPaintTail } from './hwp5-drawing-paint-tail.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { strokeDashPattern } from './stroke-dash-pattern.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';

const ellipseKind = 0x24656c6c;

function isObservedHairlineBase(style) {
  return (
    (style?.fileVersion === 0x05000400 ||
      (style?.fileVersion === 0x05010001 && style.shadow?.kind === 0)) &&
    style.borderLayout === 'observed13' &&
    style.tailLayout === 'alpha_shadow_metadata' &&
    style.fill_known &&
    style.fill_flags === 0 &&
    style.additional_bytes === 0 &&
    style.border.width === 0 &&
    style.border.outline === 0 &&
    style.border.attributes.raw === 0xc0000041
  );
}

function observedHairlinePaint(style) {
  if (
    !isObservedHairlineBase(style) ||
    style.metadata?.shadow_alpha !== 0 ||
    hwp5DrawingPaintTail(style).state !== 'selected'
  )
    return null;
  const strokeColor = colorrefCss(style.border.color);
  if (!strokeColor) return null;
  return {
    state: 'planned',
    fill: { state: 'none' },
    strokeEnabled: true,
    strokeColor,
    // Each paired 5.0.4.0 and 5.1.0.1 export uses a solid 0.12 pt stroke for this source profile.
    lineWidth: 0.16,
    dash: [],
  };
}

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
  content.hwp5EllipseLabels = [];
  for (const section of new Set([...standalone, ...(groups ?? [])].map((row) => row.section))) {
    let points;
    try {
      points = editor.drawingEllipsePoints(section);
    } catch {
      // Optional on older runtimes. Unprojected roots still count toward incomplete coverage.
      continue;
    }
    const direct = standalone.filter((row) => row.section === section);
    for (const root of direct) {
      const source = projectHwp5Ellipse(content, root, points);
      if (source) content.ellipses.push({ section, source });
    }
    for (const group of (groups ?? []).filter((row) => row.section === section)) {
      const matches = roots.filter(
        (root) => root.section === section && root.componentNode === group.rootAnchor,
      );
      if (matches.length !== 1) continue;
      const [root] = matches;
      const label = inlineLabel(content, root, group, points);
      if (label) content.hwp5EllipseLabels.push(label);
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
    // Only a line of the text gives a place in other text than that of the body.
    (!common.geometry.treat_as_character && !(flow.top_level === true && flow.host === 'body')) ||
    (common.geometry.treat_as_character
      ? group
      : ![2, 3].includes(common.flow.text_wrap) &&
        !(
          common.flow.text_wrap === 1 &&
          !group &&
          source.flags === 0x043a2000 &&
          source.rotation_angle === 0 &&
          source.component_attributes === 0x80000
        )) ||
    common.affect_line_spacing ||
    common.has_caption ||
    (content.hwp5DrawingBodies ?? []).some(
      (body) =>
        body.section === section &&
        body.controlNode === controlNode &&
        (!group || body.ownerNode === componentNode),
    )
  )
    return null;
  const hairline =
    !group && raw.ellipse_node === componentNode + 1 ? observedHairlinePaint(style) : null;
  const paintPlan = hairline ?? ellipsePaintPlan(style);
  if (!paintPlan) return null;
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

function ellipsePaintPlan(style) {
  const plan = hwp5DrawingPaintPlan(style, { ellipse: true });
  if (
    plan.state !== 'planned' ||
    style.metadata?.shadow_alpha ||
    !['none', 'solid', 'center_gradient', 'square_gradient'].includes(plan.fill.state)
  )
    return null;
  const { stroke, fill } = plan;
  const lineWidth = Math.max(0.5, hwpUnitPixels(stroke.width));
  const dash = strokeDashPattern(stroke.style, lineWidth);
  if (stroke.style === 0 ? fill.state === 'none' : !dash) return null;
  return stroke.style === 0
    ? { state: 'planned', fill, strokeEnabled: false }
    : {
        state: 'planned',
        fill,
        strokeEnabled: true,
        strokeColor: `#${stroke.color.toString(16).padStart(6, '0')}`,
        lineWidth,
        dash,
      };
}

// In a cell, one inline group can consist of a visible ring and one
// transparent ellipse containing the letter. Only the ring supplies axes.
function inlineLabel(content, root, binding, points) {
  const { section, componentNode: group, controlNode, hostParagraph, anchorUnit } = root;
  if (
    binding.depth !== 1 ||
    binding.parentContainer !== group ||
    root.source.flags !== 0x042a4311 ||
    root.source.kind_id !== 0x24636f6e ||
    root.source.rotation_angle !== 0 ||
    binding.hostParagraph !== hostParagraph ||
    binding.anchorUnit !== anchorUnit ||
    !content.paragraphs.some(
      (p) =>
        p.section === section &&
        p.paragraph === hostParagraph &&
        p.tableCell &&
        !p.clipped &&
        p.text[anchorUnit] === '\ufffc',
    )
  )
    return null;
  const children = content.hwp5DrawingComponents.filter(
    (c) => c.section === section && c.owner_node === group,
  );
  if (
    children.length !== 2 ||
    children.some(
      (c) =>
        c.kind_id !== ellipseKind ||
        c.second_id !== null ||
        c.group_count !== 1 ||
        c.rotation_angle !== 0 ||
        c.matrix_pairs !== 2,
    )
  )
    return null;
  const [ring, label] = children;
  if (
    ring.component_node !== binding.ellipseNode ||
    ring.attributes !== 0x80000 ||
    label.attributes !== 0x1080000 ||
    label.original_width !== ring.original_width ||
    label.original_height !== ring.original_height
  )
    return null;
  const bodies = (content.hwp5DrawingBodies ?? []).filter(
    (b) => b.section === section && b.controlNode === controlNode,
  );
  if (
    bodies.length !== 1 ||
    bodies[0].kind !== 'body' ||
    bodies[0].ownerNode !== label.component_node ||
    bodies[0].paragraphs.length !== 1
  )
    return null;
  const body = bodies[0],
    paragraph = body.paragraphs[0];
  if (
    !content.paragraphs.some(
      (p) =>
        p.section === section &&
        p.paragraph === paragraph &&
        !p.clipped &&
        /^[\p{L}\p{N}]$/u.test(p.text),
    )
  )
    return null;
  const selected = (items, node) =>
    items.filter(
      (r) => r.section === section && r.owner_node === group && r.component_node === node,
    );
  const line = selected(content.hwp5DrawingStyles, ring.component_node),
    hidden = selected(content.hwp5DrawingStyles, label.component_node),
    local = selected(content.hwp5DrawingLocalTransforms, label.component_node);
  if (
    line.length !== 1 ||
    hidden.length !== 1 ||
    local.length !== 1 ||
    [line[0], hidden[0]].some(
      (s) =>
        s.fileVersion !== 0x05010001 ||
        s.fill_flags !== 0 ||
        s.shadow?.kind !== 0 ||
        s.metadata?.reserved !== 0 ||
        hwp5DrawingPaintTail(s).state !== 'selected',
    ) ||
    line[0].border.attributes.raw !== 0xd1000041 ||
    hidden[0].border.attributes.raw !== 0xd1000040
  )
    return null;
  const paintPlan = ellipsePaintPlan(line[0]);
  const axes = points.filter(
    (p) => p.component_node === ring.component_node && p.owner_node === group,
  );
  if (axes.length !== 1 || !paintPlan?.strokeEnabled) return null;
  const [a, b, c, d, e, f] = local[0].matrix;
  const [center, u, v] = axes[0].points;
  if (
    !(a > 0 && e > 0) ||
    b !== 0 ||
    d !== 0 ||
    Math.abs(center[0] - (c + (a * label.original_width) / 2)) > Math.abs(u[0] - center[0]) / 2 ||
    Math.abs(center[1] - (f + (e * label.original_height) / 2)) > Math.abs(v[1] - center[1]) / 2
  )
    return null;
  const common = hwp5DrawingGeometry(root.source);
  return {
    section,
    paragraph,
    group,
    drawingNode: label.component_node,
    listNode: body.listNode,
    ring: {
      section,
      source: {
        node: ring.component_node,
        sourceOnly: true,
        owner: { paragraph: hostParagraph + 1, anchor_node: group, anchor_unit: anchorUnit },
        common: {
          ...common,
          group_context: { parent_container: group, root_anchor: group, depth: 1 },
        },
        hwp5: { points: axes[0].points, paintPlan },
      },
    },
  };
}
