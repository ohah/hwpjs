import { createDrawingSelectionObservationQuery } from './drawing-observation.mjs';
import { floatingEquationSource } from './floating-equation.mjs';
import { groupAround } from './object-arrangement.mjs';
import { objectDetail } from './object-details.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { signedInt32 } from './signed-int32.mjs';

const nodeOf = (target) => target.pictureNode ?? target.drawingNode ?? target.equationNode;
const stored = (geometry) =>
  geometry && {
    width: geometry.width,
    height: geometry.height,
    horizontalOffset: signedInt32(geometry.horizontal_offset ?? geometry.horizontalOffset),
    verticalOffset: signedInt32(geometry.vertical_offset ?? geometry.verticalOffset),
    treatAsCharacter: geometry.treat_as_character ?? geometry.treatAsCharacter,
  };

/** The sides of an object before it turned, from the upright box around it. Null close to 45 degrees. */
function sidesInBox({ width, height }, angle) {
  const radians = (angle * Math.PI) / 180;
  const c = Math.abs(Math.cos(radians)),
    s = Math.abs(Math.sin(radians));
  const size = c * c - s * s;
  if (Math.abs(size) < 0.02) return null;
  const sides = [(width * c - height * s) / size, (height * c - width * s) / size];
  return sides.every((side) => side >= 0) ? sides : null;
}
const cornerSides = (corners) =>
  Array.isArray(corners) && corners.length === 4
    ? [corners[1], corners[3]].map((corner) =>
        Math.hypot(corner[0] - corners[0][0], corner[1] - corners[0][1]),
      )
    : null;

function turnedRow(content, target) {
  if (target.kind === 'picture') {
    const row = content.pictures?.find(
      (item) => item.section === target.section && item.pictureNode === target.pictureNode,
    );
    const { angle, flip } = row?.transform ?? {};
    return row && { geometry: row.geometry, angle, flip, corners: row.renderingCorners, row };
  }
  const row = createDrawingSelectionObservationQuery(content).get(
    target.section,
    target.drawingNode,
  )?.row;
  // A line keeps its place apart from its form.
  const source = row?.source?.common ?? row?.source?.placement ?? row?.source;
  const { angle, flip } = source?.rendering ?? source?.transform ?? {};
  const corners = row?.source?.rendering_corners;
  return row && { geometry: source?.geometry, angle, flip, corners, row: source, source };
}

/**
 * The frame of an object that only a rewrite of its section can move or resize: a group, a
 * floating formula, and a drawing or a picture that turned or became its mirror image. `width` and
 * `height` are its sides before it turned. Null for the others.
 */
export function rewrittenFrame(content, target) {
  if (!content || content.limited || content.readOnly || !target) return null;
  const { section } = target,
    node = nodeOf(target);
  if (target.kind === 'equation') {
    const source = floatingEquationSource(content, target);
    return source
      ? {
          section,
          node,
          angle: 0,
          frame: stored(source.geometry),
          editable: { size: false, position: true },
        }
      : null;
  }
  if (target.kind !== 'picture' && target.kind !== 'drawing') return null;
  const found = turnedRow(content, target);
  if (!found?.geometry) return null;
  const group = target.kind === 'drawing' && found.row?.container_node === node;
  if (!group && groupAround(content, section, node)) return null;
  const detail = objectDetail(content, target);
  const angle = found.angle ?? detail?.angle ?? 0,
    turned =
      angle % 360 !== 0 || found.flip?.some(Boolean) === true || (!group && detail?.sides != null);
  const frame = stored(found.geometry);
  // The engine measures shapes without text only where they lie in front of the text.
  const beside =
    (found.row?.hwpxPolygon === true || found.row?.hwp5Polygon === true) &&
    frame.treatAsCharacter === false &&
    found.row.flow?.text_wrap < 3;
  if (!group && !turned && !beside) return null;
  const absolute =
    (found.geometry.width_relative ?? found.geometry.widthRelative) === 4 &&
    (found.geometry.height_relative ?? found.geometry.heightRelative) === 2;
  const component = found.source?.component;
  const sides = !turned
    ? [frame.width, frame.height]
    : (detail?.sides ??
      cornerSides(found.corners) ??
      sidesInBox(frame, angle) ??
      (component && [component.current_width, component.current_height]));
  const locked = detail?.locked === true;
  const guarded = locked || (found.row?.size_protected ?? found.row?.sizeProtected) === true;
  const drawn = found.row?.rendering_polygon;
  return {
    section,
    node,
    angle,
    ...(turned && drawn && { aside: middleAside(drawn, frame) }),
    frame: {
      ...frame,
      ...(sides && {
        width: Math.max(1, Math.round(sides[0])),
        height: Math.max(1, Math.round(sides[1])),
      }),
    },
    editable: {
      size: absolute && !guarded && sides !== null && sides !== undefined,
      position: !locked && frame.treatAsCharacter === false,
    },
  };
}

/** How far the middle of an object lies from that of the points which are painted, in HWPUNIT. */
function middleAside(points, frame) {
  return [frame.width, frame.height].map((size, axis) => {
    const values = points.map((point) => point[axis]);
    return size / 2 - (Math.min(...values) + Math.max(...values)) / 2;
  });
}

/** The sides of an object as they lie on the page, around the middle of its painted box. */
export function turnedBasis(rectangle, { frame, angle, aside = [0, 0] }) {
  if (!rectangle || rectangle.transform !== undefined) return null;
  const { width, height } = frame;
  if (!(width > 0) || !(height > 0)) return null;
  const radians = (angle * Math.PI) / 180,
    c = angle % 90 === 0 ? Math.round(Math.cos(radians)) : Math.cos(radians),
    s = angle % 90 === 0 ? Math.round(Math.sin(radians)) : Math.sin(radians);
  const across = hwpUnitPixels(width),
    down = hwpUnitPixels(height);
  const x = [across * c, across * s],
    y = [-down * s, down * c];
  const origin = [
    rectangle.x + rectangle.width / 2 + hwpUnitPixels(aside[0]) - (x[0] + y[0]) / 2,
    rectangle.y + rectangle.height / 2 + hwpUnitPixels(aside[1]) - (x[1] + y[1]) / 2,
  ];
  return {
    width,
    height,
    origin,
    x,
    y,
    determinant: across * down,
    corner: [origin[0] + x[0] + y[0], origin[1] + x[1] + y[1]],
    pageClip: rectangle.pageClip,
  };
}

/** The edit that puts a floating object at other distances. */
export const placeEdit = ({ section, node, frame }, patch) => ({
  action: 'rewrite',
  change: 'place',
  section,
  node,
  x: patch.horizontalOffset ?? frame.horizontalOffset,
  y: patch.verticalOffset ?? frame.verticalOffset,
});
/** The edit that gives an object other sides. What lies across from the handle stays where it is. */
export const resizeEdit = ({ section, node, frame }, patch, { xSide = 1, ySide = 1 } = {}) => ({
  action: 'rewrite',
  change: 'resize',
  section,
  node,
  width: patch.width ?? frame.width,
  height: patch.height ?? frame.height,
  x: 1 - xSide,
  y: 1 - ySide,
});
