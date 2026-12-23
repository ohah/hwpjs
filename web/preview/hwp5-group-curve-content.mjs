import { affinePoint, hwpRenderingMatrix } from './affine-point-geometry.mjs';
import { catmullRomCommands } from './catmull-rom-commands.mjs';
import { curveCommandBounds, mapCurveCommands } from './curve-command-geometry.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { strokeDashPattern } from './stroke-dash-pattern.mjs';

export function projectHwp5GroupCurves(content, containers) {
  const curves = [];
  for (const parent of containers) {
    const context = parent.source.group_context;
    const rootNode = context?.root_anchor ?? parent.containerNode;
    const group = {
      parent_container: parent.containerNode,
      root_anchor: rootNode,
      depth: (context?.depth ?? 0) + 1,
    };
    for (const child of parent.source.shape_children) {
      if (child.kind !== 'curve') continue;
      const curve = projectCurve(content, parent, child.node, group);
      if (curve) curves.push(curve);
    }
  }
  return curves;
}

function projectCurve(content, parent, curveNode, group) {
  const { section, hostParagraph, anchorUnit, containerNode } = parent;
  const unique = (rows) => {
    const same = (rows ?? []).filter(
      (row) => row.section === section && row.component_node === curveNode,
    );
    return same.length === 1 ? same[0] : null;
  };
  const raw = unique(content.hwp5CurvePoints);
  const local = unique(content.hwp5DrawingLocalTransforms);
  const style = unique(content.hwp5DrawingStyles);
  if (
    raw?.layout !== 'observed_i32_points' ||
    ![0, 4].includes(raw.extra_bytes) ||
    local?.owner_node !== containerNode ||
    style?.owner_node !== containerNode ||
    raw.raw_points.length < 2 ||
    raw.raw_points.length > 65537 ||
    raw.segments.length !== raw.raw_points.length - 1 ||
    (content.hwp5DrawingBodies ?? []).some(
      (body) => body.section === section && body.ownerNode === curveNode,
    )
  )
    return null;

  const points = raw.raw_points;
  const first = points[0];
  const last = points.at(-1);
  const closed = points.length >= 4 && first[0] === last[0] && first[1] === last[1];
  let localCommands;
  if (raw.segments.every((kind) => kind === 0)) {
    localCommands = points.map(([x, y], i) => ({ kind: i ? 'lineTo' : 'moveTo', x, y }));
    if (closed) localCommands.push({ kind: 'closePath' });
  } else if (raw.segments.every((kind) => kind === 1)) {
    // The format identifies curved knot intervals. Use sampled cubic interpolation for
    // preview, without interpreting source knots as controls or asserting native parity.
    localCommands = catmullRomCommands(closed ? points.slice(0, -1) : points, { closed }).commands;
  }
  const matrix = hwpRenderingMatrix(local.matrix);
  if (!matrix || !localCommands) return null;
  const commands = mapCurveCommands(localCommands, (point) =>
    affinePoint(matrix, point)?.map(hwpUnitPixels),
  );
  const bounds = curveCommandBounds(commands);
  if (!bounds || (!bounds.width && !bounds.height)) return null;

  const sourcePaint = hwp5DrawingPaintPlan(style);
  if (
    sourcePaint.state !== 'planned' ||
    style.metadata?.shadow_alpha ||
    !['none', 'solid'].includes(sourcePaint.fill.state) ||
    (!closed && sourcePaint.fill.state !== 'none')
  )
    return null;
  const { stroke, fill } = sourcePaint;
  const lineWidth = Math.max(0.5, hwpUnitPixels(stroke.width));
  const dash = strokeDashPattern(stroke.style, lineWidth);
  if (stroke.style === 0 ? fill.state !== 'solid' : !dash) return null;
  const paintPlan =
    stroke.style === 0
      ? { state: 'planned', fill, strokeEnabled: false }
      : {
          state: 'planned',
          fill,
          strokeColor: `#${stroke.color.toString(16).padStart(6, '0')}`,
          lineWidth,
          dash,
        };
  return {
    section,
    curveNode,
    parentContainer: containerNode,
    owner: {
      anchor_node: group.root_anchor,
      paragraph: hostParagraph + 1,
      anchor_unit: anchorUnit,
    },
    source: {
      node: curveNode,
      sourceOnly: true,
      common: { group_context: group, flow: { z_order: 0 } },
      hwp5Curve: { geometry: { state: 'resolved', commands, bounds }, paintPlan },
    },
  };
}
