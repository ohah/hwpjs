/** A 3D bar chart seen square-on: the front keeps its shape and the depth
 * runs back at the angles of the view. Shares are measured on Hangul's own. */
import { shadeChartColor } from './chart-look.mjs';

const FLOOR_DEPTH = 0.8;
const USUAL_DEPTH_GAP = 150;
const FRONT_RATIO = 1.86;
// The full-size printed view leaves space on both sides of the floor.
const LABELLED_FRONT_RATIO = 2.05;
const LEFT_SHARE = 0.41;
const BAR_SETBACK = 0.42;
const CAP_SHADE = 0.72;
const SIDE_SHADE = 0.49;

const sine = (degrees) => Math.sin((degrees * Math.PI) / 180);

/**
 * The front plane and the way to the back plane, inside the area of a flat
 * chart. across is true for bars that lie on their side.
 */
export function chartBar3DRoom({ camera, layers, categories, across, labelEm }, area) {
  const count = Math.max(1, layers ?? 1);
  const share =
    ((FLOOR_DEPTH * count) / Math.max(1, categories)) *
    (camera.depth_percent / 100) *
    ((100 + camera.gap_depth) / (100 + USUAL_DEPTH_GAP));
  const [turn, tilt] = [sine(camera.rotation_y), sine(camera.rotation_x)];
  const ratio = ((labelEm ? LABELLED_FRONT_RATIO : FRONT_RATIO) * 100) / camera.height_percent;
  let width, height, depth;
  if (across) {
    height = area.height / (1 + share * Math.abs(tilt));
    depth = share * height;
    width = Math.min(area.width - depth * Math.abs(turn), ratio * height);
  } else {
    const sideSpace = labelEm ? Math.min(area.width / 4, labelEm * 2.7) : 0;
    width = Math.min(
      (area.width - sideSpace) / (1 + share * Math.abs(turn)),
      (ratio * area.height) / (1 + ratio * share * Math.abs(tilt)),
    );
    depth = share * width;
    height = area.height - depth * Math.abs(tilt);
  }
  const offset = { x: depth * turn, y: -depth * tilt };
  const spare = area.width - width - Math.abs(offset.x);
  return {
    plot: {
      x: area.x + Math.max(0, spare) * (labelEm ? 0.5 : LEFT_SHARE) + Math.max(0, -offset.x),
      y: area.y + Math.max(0, -offset.y),
      width,
      height,
    },
    // One layer of depth per series when they stand behind each other.
    depth: { ...offset, length: depth / count, turn, tilt },
  };
}

export function validChartBar3D(value) {
  return (
    !!value &&
    Array.isArray(value.base_bars) &&
    value.base_bars.every(
      ({ rectangle: r }) => r && [r.x, r.y, r.width, r.height].every(Number.isFinite),
    ) &&
    [
      value.camera?.rotation_x,
      value.camera?.rotation_y,
      value.camera?.depth_percent,
      value.camera?.height_percent,
      value.camera?.gap_depth,
    ].every(Number.isFinite) &&
    value.camera.height_percent > 0 &&
    (value.series_layers === null || Array.isArray(value.series_layers))
  );
}

/** Visible faces from the back to the front, in the coordinates of data. */
export function chartBar3DFaces(value, direction, data, depth) {
  const layers = value.series_layers && new Map(value.series_layers.map((node, i) => [node, i]));
  const across = direction === 'bar';
  const boxes = [];
  for (const bar of value.base_bars) {
    const r = bar.rectangle;
    if (r.width === 0 || r.height === 0) continue;
    const x = data.x + r.x * data.width;
    const y = data.y + r.y * data.height;
    const width = r.width * data.width;
    const height = r.height * data.height;
    const thickness = Math.min(
      depth.length,
      ((across ? height : width) * value.camera.depth_percent) / 100,
    );
    const layer = layers?.get(bar.series_node) ?? 0;
    const near = layer * depth.length + (depth.length - thickness) * BAR_SETBACK;
    boxes.push({ bar, layer, x, y, width, height, near, far: near + thickness });
  }
  const eastward = depth.turn < 0 ? -1 : 1;
  const upward = depth.tilt < 0 ? -1 : 1;
  boxes.sort((a, b) => {
    const sideways = (a.x - b.x) * eastward;
    const rising = (b.y + b.height - a.y - a.height) * upward;
    return b.layer - a.layer || (across ? rising || sideways : sideways || rising);
  });
  const faces = [];
  for (const { bar, x, y, width, height, near, far } of boxes) {
    const at = (px, py, z) => ({ x: px + z * depth.turn, y: py - z * depth.tilt });
    const add = (kind, points) =>
      faces.push({ kind, series_node: bar.series_node, index: bar.index, points });
    const [right, bottom] = [x + width, y + height];
    if (depth.tilt !== 0) {
      const edge = depth.tilt > 0 ? y : bottom;
      add('cap', [
        at(x, edge, near),
        at(x, edge, far),
        at(right, edge, far),
        at(right, edge, near),
      ]);
    }
    if (depth.turn !== 0) {
      const edge = depth.turn > 0 ? right : x;
      add('side', [
        at(edge, y, near),
        at(edge, bottom, near),
        at(edge, bottom, far),
        at(edge, y, far),
      ]);
    }
    add('front', [
      at(x, y, near),
      at(right, y, near),
      at(right, bottom, near),
      at(x, bottom, near),
    ]);
  }
  return faces;
}

/** x and y are where the coordinates of data and depth start on the canvas. */
export function paintChartBar3D(ctx, value, layout, x, y, color) {
  if (!validChartBar3D(value) || !layout.depth) return false;
  const faces = chartBar3DFaces(value, layout.direction, layout.data, layout.depth);
  if (faces.some((face) => face.points.some((point) => !Number.isFinite(point.x + point.y))))
    return false;
  ctx.save();
  try {
    ctx.lineWidth = 1;
    ctx.lineJoin = 'round';
    for (const face of faces) {
      const base = color(face.series_node);
      if (base === 'none') continue;
      ctx.fillStyle =
        face.kind === 'front'
          ? base
          : shadeChartColor(base, face.kind === 'cap' ? CAP_SHADE : SIDE_SHADE);
      ctx.strokeStyle = base;
      ctx.beginPath();
      for (const [i, point] of face.points.entries())
        ctx[i ? 'lineTo' : 'moveTo'](x + point.x, y + point.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    return true;
  } finally {
    ctx.restore();
  }
}
