import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { fillEdit, fillWord } from './fill-words.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { objectMovePlacement } from './object-move-geometry.mjs';
import { rewrittenFrame } from './object-frame.mjs';
import { groupMembers, memberBox, objectDetail } from './object-details.mjs';
import { signedInt32 } from './signed-int32.mjs';

const css = (color) => `#${color.toString(16).padStart(6, '0')}`;
const nodeOf = (target) => target.pictureNode ?? target.drawingNode;
const parts = (row) =>
  [row, row?.source, row?.source?.placement, row?.source?.common].filter(Boolean);
const first = (row, read) =>
  parts(row)
    .map(read)
    .find((value) => value !== undefined && value !== null);

function rowOf(content, target) {
  if (target.kind === 'picture')
    return content.pictures?.find(
      (row) => row.section === target.section && row.pictureNode === target.pictureNode,
    );
  return target.kind === 'drawing'
    ? createDrawingSelectionObservationQuery(content).get(target.section, target.drawingNode)?.row
    : null;
}

/** A line that carries arrows tells its stroke in the words of the file. */
function strokeOf(row) {
  const stroke = first(row, (part) => part.stroke);
  if (stroke) return stroke;
  const attributes = row.source?.sourceStroke?.attributes;
  const style = ['NONE', 'SOLID', 'DOT', 'DASH', 'DASH_DOT', 'DASH_DOT_DOT'].indexOf(
    attributes?.style,
  );
  return style >= 0 && /^#[0-9a-f]{6}$/i.test(attributes.color)
    ? {
        style,
        width: Number(attributes.width),
        color: Number.parseInt(attributes.color.slice(1), 16),
      }
    : null;
}
function fillOf(content, target, row) {
  const source = row.source?.common ?? row.source;
  const plan =
    row.source?.hwp5?.paintPlan?.fill ??
    drawingFillPlan(content, {
      ...row,
      section: target.section,
      drawingNode: target.drawingNode,
      source,
    });
  return fillWord(plan);
}
function pictureLook(row) {
  if (row.imageSource) {
    const { brightRaw, contrastRaw, effectRaw } = row.imageSource;
    return {
      brightness: Number(brightRaw ?? 0) || 0,
      contrast: Number(contrastRaw ?? 0) || 0,
      effect: Math.max(0, ['REAL_PIC', 'GRAY_SCALE', 'BLACK_WHITE'].indexOf(effectRaw)),
    };
  }
  const { brightness = 0, contrast = 0, effect = 0 } = row.source ?? {};
  return { brightness, contrast, effect: effect <= 2 ? effect : 0 };
}

/** Where the page can show an object beside its text, and where it can be selected again. */
function wrapsOf(content, target, row, wrap) {
  const { source } = row;
  const free =
    target.kind === 'picture' ||
    source?.text != null ||
    source?.container_node === target.drawingNode ||
    (source?.hwpxPolygon === true && source.wrappedShape !== 'rectangles') ||
    source?.hwp5Polygon === true ||
    (content.format === 'hwp5' ? source?.rectangle != null : row.primitive === 'ellipse');
  const known = free ? [0, 1, 2, 3] : source?.rectangle || source?.wrappedShape ? [0, 1, 3] : [3];
  return known.includes(wrap) ? known : [...known, wrap].toSorted((a, b) => a - b);
}

/**
 * What the properties of a floating or inline picture, shape or group say now. Parts that the object
 * does not have are null. Null for charts, formulas and objects inside a group.
 */
export function objectLook(content, target) {
  const row = target && rowOf(content, target);
  if (!row) return null;
  const read = (part) => part.geometry;
  const geometry = parts(row)
    .map(read)
    .find((item) => (item?.treat_as_character ?? item?.treatAsCharacter) !== undefined);
  const flow = first(row, (part) => part.flow);
  if (!geometry || !flow || row.source?.group_context || row.source?.common?.group_context)
    return null;
  const own = rewrittenFrame(content, target);
  const group = row.source?.container_node === target.drawingNode && target.kind === 'drawing';
  const line = row.primitive === 'line';
  const stored = {
    width: geometry.width,
    height: geometry.height,
    horizontalOffset: signedInt32(geometry.horizontal_offset ?? geometry.horizontalOffset),
    verticalOffset: signedInt32(geometry.vertical_offset ?? geometry.verticalOffset),
  };
  const shape = target.kind === 'drawing' && !group;
  const stroke = shape ? strokeOf(row) : null;
  const paint = first(row, (part) => part.paint);
  const fill = shape && !line ? fillOf(content, target, row) : null;
  const detail = objectDetail(content, target);
  return {
    section: target.section,
    node: nodeOf(target),
    kind: group ? 'group' : line ? 'line' : target.kind,
    ...stored,
    ...(own && { width: own.frame.width, height: own.frame.height }),
    sizable: own ? own.editable.size : true,
    inLine: (geometry.treat_as_character ?? geometry.treatAsCharacter) === true,
    placed: objectMovePlacement(content, target) !== null,
    wrap: flow.text_wrap ?? flow.textWrap,
    wraps: wrapsOf(content, target, row, flow.text_wrap ?? flow.textWrap),
    margins: [...(flow.outside_margins ?? flow.outsideMargins ?? [0, 0, 0, 0])].map(
      (margin) => margin ?? 0,
    ),
    fixedSize: first(row, (part) => part.size_protected ?? part.sizeProtected) === true,
    // HWP has no place for the protection of an object.
    locked: detail && content.format === 'hwpx' ? detail.locked : null,
    numbers: detail?.number ?? null,
    caption: detail?.caption ?? null,
    // HWP keeps the mark for a fixed size only beside a paragraph.
    fixable:
      content.format === 'hwpx' || objectMovePlacement(content, target)?.verticalReference === 2,
    line: stroke && {
      style: stroke.style,
      width: stroke.width,
      color: css(stroke.color ?? 0),
    },
    fill,
    picture: target.kind === 'picture' ? pictureLook(row) : null,
    shadow: fill !== null && {
      kind: paint?.shadow_type ?? 0,
      color: css(paint?.shadow?.color ?? 0xb2b2b2),
      x: Math.abs(paint?.shadow?.x ?? 0),
      y: Math.abs(paint?.shadow?.y ?? 0),
    },
  };
}

/** Objects of a group stand in lists of their kinds. HWP keeps their looks in a list of its own. */
function memberRow(content, section, { nodes }) {
  const known = (row) => row.section === section && nodes.includes(memberNode(row));
  for (const key of [
    'ellipses',
    'lines',
    'groupRectangles',
    'groupCurves',
    'polygons',
    'drawings',
  ]) {
    const row = content[key]?.find(known);
    if (row) return key === 'lines' ? { ...row, primitive: 'line' } : row;
  }
  const styles = content.hwp5DrawingStyles?.find(
    (row) => row.section === section && nodes.includes(row.component_node),
  );
  const plan = styles && hwp5DrawingPaintPlan(styles);
  return plan?.state === 'planned'
    ? {
        section,
        drawingNode: styles.component_node,
        source: { hwp5: { paintPlan: plan }, stroke: plan.stroke, paint: plan.paint },
      }
    : null;
}
const memberNode = (row) =>
  row.drawingNode ?? row.rectangleNode ?? row.curveNode ?? row.lineNode ?? row.source?.node;

/** What the window shows of an object in a group: its place there, its line, its fill and its picture. */
export function memberLook(content, group, node) {
  const members = groupMembers(content, group);
  const detail = members.find((row) => row.nodes[0] === node);
  if (!detail?.corners) return null;
  const same = (own) => detail.nodes.includes(own);
  const picture = content.pictures?.find(
    (row) => row.section === group.section && same(row.pictureNode),
  );
  const target = picture
    ? { kind: 'picture', section: group.section, pictureNode: picture.pictureNode }
    : { kind: 'drawing', section: group.section, drawingNode: node };
  const row = picture ?? memberRow(content, group.section, detail);
  const inner = members.length && content.objectDetails.some((item) => item.parent === node);
  const stroke = row && !picture && !inner ? strokeOf(row) : null;
  const line = row?.primitive === 'line';
  const paint = row && first(row, (part) => part.paint);
  const fill = row && !picture && !inner && !line ? fillOf(content, target, row) : null;
  const { x, y, width, height } = memberBox(detail);
  return {
    section: group.section,
    node: group.drawingNode,
    inside: node,
    kind: inner ? 'group' : line ? 'line' : target.kind,
    width: Math.round(width),
    height: Math.round(height),
    horizontalOffset: Math.round(x),
    verticalOffset: Math.round(y),
    sizable: true,
    inLine: false,
    placed: true,
    wrap: null,
    wraps: [],
    margins: null,
    fixedSize: false,
    fixable: false,
    locked: null,
    numbers: null,
    caption: null,
    line: stroke && { style: stroke.style, width: stroke.width, color: css(stroke.color ?? 0) },
    fill,
    picture: picture ? pictureLook(picture) : null,
    shadow: fill !== null && {
      kind: paint?.shadow_type ?? 0,
      color: css(paint?.shadow?.color ?? 0xb2b2b2),
      x: Math.abs(paint?.shadow?.x ?? 0),
      y: Math.abs(paint?.shadow?.y ?? 0),
    },
  };
}

const rgb = (color) => Number.parseInt(color.slice(1), 16);
/** Which way a parallel shadow falls: to the left or the right, up or down. */
export const shadowSides = (kind) => [kind % 2 ? -1 : 1, kind > 2 ? 1 : -1];

/** The edits that give an object the chosen properties. Those that stay as they are need none. */
export function lookEdits(look, chosen) {
  const edits = [];
  const add = (change, more) =>
    edits.push({
      action: 'rewrite',
      change,
      section: look.section,
      node: look.node,
      ...(look.inside !== undefined && { inside: look.inside }),
      ...more,
    });
  const has = (key) => chosen[key] !== undefined && look[key] !== null && look[key] !== undefined;
  const differs = (key) => has(key) && chosen[key] !== look[key];
  // A protected object takes nothing else, so its protection goes first and comes last.
  if (look.locked && chosen.locked === false) add('lock', { value: 0 });
  const sized = look.sizable && (differs('width') || differs('height'));
  if (sized && look.inside === undefined)
    add('resize', {
      width: chosen.width ?? look.width,
      height: chosen.height ?? look.height,
      x: 0,
      y: 0,
    });
  const inLine = chosen.inLine ?? look.inLine;
  if (differs('inLine')) add('stand', { value: inLine ? 1 : 0 });
  if (look.inside !== undefined) {
    const x = (chosen.horizontalOffset ?? look.horizontalOffset) - look.horizontalOffset,
      y = (chosen.verticalOffset ?? look.verticalOffset) - look.verticalOffset;
    // A side that stays has no number.
    const side = (key) => (differs(key) ? { [key]: chosen[key] } : {});
    if (x || y || sized) add('shift', { x, y, ...side('width'), ...side('height') });
  } else if (!inLine) {
    // An object from a line of the text can have an old wrap that the page does not show.
    const wrap = chosen.wrap ?? (look.inLine && look.wraps.length < 4 ? 3 : look.wrap);
    if (wrap !== look.wrap) add('flow', { value: wrap });
    if (differs('horizontalOffset') || differs('verticalOffset'))
      add('place', {
        x: chosen.horizontalOffset ?? look.horizontalOffset,
        y: chosen.verticalOffset ?? look.verticalOffset,
      });
  }
  if (has('margins')) {
    const margins = look.margins.map((margin, index) => chosen.margins[index] ?? margin);
    if (margins.some((margin, index) => margin !== look.margins[index]))
      add('margins', { x: margins[0], y: margins[1], width: margins[2], height: margins[3] });
  }
  if (has('line')) {
    const line = { ...look.line, ...chosen.line };
    if (['style', 'width', 'color'].some((key) => line[key] !== look.line[key]))
      add('line-look', { value: line.style, width: line.width, color: rgb(line.color) });
  }
  if (differs('fill') && chosen.fill !== 'other') add('fill', fillEdit(chosen.fill));
  if (has('picture')) {
    const picture = { ...look.picture, ...chosen.picture };
    if (['brightness', 'contrast', 'effect'].some((key) => picture[key] !== look.picture[key]))
      add('picture-look', { value: picture.effect, x: picture.brightness, y: picture.contrast });
  }
  if (chosen.shadow && look.shadow) {
    const shadow = { ...look.shadow, ...chosen.shadow };
    if (['kind', 'color', 'x', 'y'].some((key) => shadow[key] !== look.shadow[key])) {
      const [right, down] = shadowSides(shadow.kind);
      add('shadow', {
        value: shadow.kind,
        color: rgb(shadow.color),
        // No distance to the left is no negative zero.
        x: shadow.kind ? shadow.x * right + 0 : 0,
        y: shadow.kind ? shadow.y * down + 0 : 0,
      });
    }
  }
  if (differs('numbers')) add('number-kind', { value: chosen.numbers });
  if (has('caption')) {
    const caption = { ...look.caption, ...chosen.caption };
    if (['side', 'gap', 'width', 'whole'].some((key) => caption[key] !== look.caption[key]))
      add('caption', {
        value: caption.side,
        x: caption.gap,
        y: caption.whole ? 1 : 0,
        width: Math.max(1, caption.width),
      });
  }
  // A size that is fixed takes no other one, so this comes last.
  if (look.fixable && differs('fixedSize')) add('fix-size', { value: chosen.fixedSize ? 1 : 0 });
  if (look.locked === false && chosen.locked) add('lock', { value: 1 });
  return edits;
}
