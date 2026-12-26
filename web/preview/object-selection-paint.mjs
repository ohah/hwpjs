import { currentEquationObjectOwner } from './equation-object-selection.mjs';
import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { drawingStrokeParts } from './stroke-dash-pattern.mjs';
import { standsInLine } from './inline-shape-host.mjs';
import { currentHwp5ChartSelectionTarget, sameHwp5ChartOwner } from './hwp5-chart-resources.mjs';
const same = (a, b) =>
  !!a &&
  !!b &&
  a.kind === b.kind &&
  a.section === b.section &&
  (a.kind === 'chart'
    ? a.wrapper === b.wrapper
    : a.kind === 'hwp5-chart'
      ? a.controlNode === b.controlNode
      : a.kind === 'equation'
        ? a.equationNode === b.equationNode
        : a.kind === 'drawing' && a.drawingNode === b.drawingNode);
const rectangle = (r) =>
  r && [r.x, r.y, r.width, r.height].every(Number.isFinite) && r.width > 0 && r.height > 0;
/** Decoration only. Inputs are successful paints from this frame, never preview geometry or edit authority. */
export function objectSelectionRectangle(target, content, charts, drawings, equations, press) {
  if (target?.kind === 'equation') {
    if (!currentEquationObjectOwner(content, target)) return null;
    const matches = (equations ?? []).filter((frame) => same(frame.target, target));
    return pressedInstance(matches.filter(rectangle), press);
  }
  if (!target || !['chart', 'hwp5-chart', 'drawing'].includes(target.kind)) return null;
  let owner;
  if (target.kind === 'drawing') {
    const observed = createDrawingSelectionObservationQuery(content).get(
      target.section,
      target.drawingNode,
    );
    if (!observed?.activationSafe) return null;
    owner = observed.row;
  } else if (target.kind === 'hwp5-chart') {
    owner = currentHwp5ChartSelectionTarget(content, target);
    if (!owner) return null;
  } else {
    const owners = (content.chartTargets ?? []).filter(
      (row) => row.section === target.section && row.wrapper === target.wrapper,
    );
    if (owners.length !== 1) return null;
    owner = owners[0];
  }
  if (owner.error || owner.sourceError || owner.error_name) return null;
  const candidates =
    target.kind === 'hwp5-chart'
      ? (charts ?? []).filter(
          (i) =>
            !i.provisional &&
            i.target?.kind === 'hwp5-chart' &&
            i.target.section === target.section &&
            i.target.controlNode === target.controlNode &&
            sameHwp5ChartOwner(i.target.owner, owner.owner),
        )
      : target.kind === 'chart'
        ? (charts ?? []).filter(
            (i) =>
              !i.provisional &&
              i.target?.section === target.section &&
              i.target?.wrapper === target.wrapper,
          )
        : (drawings ?? []).filter((i) => i.source === owner.source).map((i) => i.rectangle);
  const unique = new Map();
  for (const r of candidates)
    if (rectangle(r)) unique.set(JSON.stringify([r.x, r.y, r.width, r.height]), r);
  return pressedInstance([...unique.values()], press);
}

/** A header shows its objects on each of its pages. The pressed one is meant. */
export function pressedInstance(items, press) {
  if (items.length < 2 || !press) return items.length === 1 ? items[0] : null;
  const away = ({ x, y, width, height }) =>
    Math.hypot(x + width / 2 - press.x, y + height / 2 - press.y);
  return items.reduce((near, item) => (away(item) < away(near) ? item : near));
}
export function sameObjectSelection(a, b) {
  return same(a, b);
}
export function paintObjectSelection(ctx, rectangle, scrollTop) {
  if (!rectangle || !Number.isFinite(scrollTop)) return false;
  ctx.save();
  try {
    ctx.strokeStyle = '#145b96';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 2]);
    ctx.strokeRect(rectangle.x, rectangle.y - scrollTop, rectangle.width, rectangle.height);
  } finally {
    ctx.restore();
  }
  return true;
}

/** A foreground standalone rectangle can witness selection through completed fill. */
export function filledRectangleSelectionFrame(item, filled, format) {
  const source = item?.drawing?.source;
  if (
    filled !== true ||
    (format !== 'hwpx' && format !== 'hwp5') ||
    source?.stroke?.style !== 0 ||
    (source.flow?.text_wrap !== 3 && !standsInLine(source.geometry)) ||
    source.group_context !== null ||
    (format === 'hwpx'
      ? item.drawing.anchorNode !== item.drawing.drawingNode
      : !Number.isSafeInteger(item.drawing.controlNode) || item.drawing.controlNode < 0) ||
    !rectangle(item.rectangle)
  )
    return null;
  return {
    source,
    rectangle: item.rectangle,
    drawing: item.drawing,
    ...(item.fill?.state === 'solid' ? { solidFillColor: item.fill.color } : {}),
  };
}

/** Outlined direct HWPX rectangles can enter selection only after the outline paints. */
export function outlinedRectangleSelectionFrame(item, outlined, format) {
  const drawing = item?.drawing;
  const source = drawing?.source;
  if (
    outlined !== true ||
    format !== 'hwpx' ||
    !drawing ||
    drawing.anchorNode !== drawing.drawingNode ||
    source?.group_context !== null ||
    (source.flow?.text_wrap !== 3 && !standsInLine(source.geometry)) ||
    !rectangle(item.rectangle)
  )
    return null;
  return { drawing, source, rectangle: item.rectangle };
}

/** Match a unique physical bare rectangle to a completed outline from this frame. */
export function paintedBareRectangleOutline(content, outlines, target) {
  const h5 = content?.format === 'hwp5';
  if (
    (!h5 && content?.format !== 'hwpx') ||
    target?.kind !== 'drawing' ||
    !Array.isArray(content.drawings) ||
    !Array.isArray(outlines)
  )
    return false;
  const matches = (row) =>
    row?.section === target.section && row.drawingNode === target.drawingNode;
  const owners = h5 ? content.drawings : content.rectangles;
  if (!Array.isArray(owners)) return false;
  const rows = owners.filter(matches);
  if (rows.length !== 1 || (!h5 && content.drawings.some(matches))) return false;
  const [row] = rows;
  const source = row.source;
  if (
    !Array.isArray(source?.rectangle?.points) ||
    source.group_context !== null ||
    (source.flow?.text_wrap !== 3 && !standsInLine(source.geometry)) ||
    !Number.isInteger(source.stroke?.width) ||
    source.stroke.width <= 0 ||
    !drawingStrokeParts(source.stroke.style)
  )
    return false;
  if (h5) {
    const roots = content.hwp5Drawings?.filter(
      (root) => root.section === target.section && root.componentNode === target.drawingNode,
    );
    if (
      roots?.length !== 1 ||
      roots[0].controlNode !== row.controlNode ||
      roots[0].source?.kind_id !== 0x24726563 ||
      source.text !== null ||
      source.caption !== null
    )
      return false;
  } else if (row.anchorNode !== target.drawingNode) return false;
  const geometry = new Set();
  for (const frame of outlines)
    if (frame.source === source && rectangle(frame.rectangle)) {
      const { x, y, width, height } = frame.rectangle;
      geometry.add(JSON.stringify([x, y, width, height]));
    }
  return geometry.size === 1;
}

/** Resolve the child only when exactly one completed text frame owns the border. */
export function groupedTextboxAtPaintedBorder(frames, x, y, tolerance) {
  if (![x, y, tolerance].every(Number.isFinite) || tolerance <= 0) return null;
  const hit = frames.filter(
    ({ rectangle: r }) =>
      x >= r.x &&
      x <= r.x + r.width &&
      y >= r.y &&
      y <= r.y + r.height &&
      Math.min(x - r.x, r.x + r.width - x, y - r.y, r.y + r.height - y) <= tolerance,
  );
  return hit.length === 1 ? hit[0].target : null;
}
