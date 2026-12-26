import { affinePoint, hwpRenderingMatrix } from './affine-point-geometry.mjs';
import { readHwp5PictureBytes } from './hwp5-picture-content.mjs';
import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { objectDetail } from './object-details.mjs';
import { selectionLines } from './styled-clipboard.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';

/**
 * What an equation, a shape or a group of shapes is, without the words of one format. Null for an
 * object that only its own format can hold, such as a chart.
 */
const at = (row) => [row.drawingNode, row.hostParagraph, row.anchorUnit];
const SHAPES = [
  ['lines', (row) => [row.anchorNode, row.paragraph, row.anchorUnit]],
  [
    'ellipses',
    ({ source }) => [source?.node, source?.owner?.paragraph - 1, source?.owner?.anchor_unit],
  ],
  ['polygons', at],
  ['drawings', at],
  ['rectangles', at],
];
const rgb = (color) => parseInt(color.slice(1), 16);
/** A color stands for a gradation or a pattern. */
const solid = (plan) => {
  const color = plan?.background ?? plan?.color ?? plan?.stops?.[0]?.color;
  if (/^#[0-9a-f]{6}$/i.test(color ?? '')) return rgb(color);
  return plan?.state === 'none' ? null : 0xffffff;
};

const STROKES = ['NONE', 'SOLID', 'DOT', 'DASH', 'DASH_DOT', 'DASH_DOT_DOT'];

function placeOf(row) {
  const parts = [row.source?.common, row, row.source, row.placement];
  const own = (name) => parts.map((part) => part?.[name]).find(Boolean);
  // Some shapes keep their points under this name too.
  const geometry = parts.map((part) => part?.geometry).find((value) => value?.width !== undefined),
    position = own('position'),
    flow = own('flow');
  if (!geometry || own('group_context')) return null;
  return {
    width: geometry.width,
    height: geometry.height,
    inLine: geometry.treat_as_character ?? geometry.treatAsCharacter,
    x: geometry.horizontal_offset ?? geometry.horizontalOffset,
    y: geometry.vertical_offset ?? geometry.verticalOffset,
    // What the offsets are measured from, down and across, and which sides.
    relations: position?.relations ?? [0, 0, 0, 0],
    wrap: flow?.text_wrap ?? flow?.textWrap ?? 3,
  };
}

function looksOf(content, name, row, node) {
  if (content.format === 'hwp5') {
    const style = content.hwp5DrawingStyles?.find(
      (item) => item.section === row.section && item.component_node === node,
    );
    const paint = style && hwp5DrawingPaintPlan(style);
    const raw = style?.border?.attributes?.raw ?? 0;
    return {
      stroke: row.stroke ?? paint?.stroke,
      fill: name === 'lines' ? null : solid(paint?.fill),
      arrows: [(raw >>> 10) & 63, (raw >>> 16) & 63].map(Boolean),
    };
  }
  const source = row.source?.common ?? row.source ?? row;
  const line = row.sourceStroke?.attributes ?? {};
  const { headStyle = 'NORMAL', tailStyle = 'NORMAL' } = line;
  return {
    stroke:
      row.stroke ??
      source.stroke ??
      (row.sourceStroke?.knownColor && {
        color: rgb(line.color),
        width: Number(line.width),
        style: Math.max(0, STROKES.indexOf(line.style)),
      }),
    fill:
      name === 'lines'
        ? null
        : solid(drawingFillPlan(content, { section: row.section, drawingNode: node, source })),
    arrows: [headStyle, tailStyle].map((style) => style !== 'NORMAL'),
  };
}

const ARROWS = [
  ['none', 'end'],
  ['start', 'both'],
];
function lineBox({ endpoints }, [head, tail]) {
  const [[x1, y1], [x2, y2]] = endpoints;
  // A new line starts at its left end, or else at the top.
  const turned = x1 > x2 || (x1 === x2 && y1 > y2);
  const [start, end] = turned ? [tail, head] : [head, tail];
  return { rising: (x2 - x1) * (y2 - y1) < 0, arrow: ARROWS[Number(start)][Number(end)] };
}
/** The points of a polygon, which reach every side of its box. */
function polygonBox(points, { width, height }) {
  if (!Array.isArray(points) || points.length < 3 || points.length > 1024) return null;
  const across = (index, size) => {
    const values = points.map((point) => point[index]);
    const low = Math.min(...values),
      room = Math.max(...values) - low;
    return values.map((value) => (room ? Math.round(((value - low) * size) / room) : 0));
  };
  const xs = across(0, width),
    ys = across(1, height);
  return { points: xs.map((x, index) => [x, ys[index]]) };
}

/** A quarter of an ellipse without its sides, by the corner that it goes around. */
function arcBox(points) {
  if (points.length < 8) return null;
  const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis]));
  const low = [Math.min(...xs), Math.min(...ys)],
    size = [Math.max(...xs) - low[0], Math.max(...ys) - low[1]];
  if (!(size[0] > 0) || !(size[1] > 0)) return null;
  const unit = points.map((point) => point.map((value, axis) => (value - low[axis]) / size[axis]));
  for (const x of [0, 1])
    for (const y of [0, 1])
      // Every point is as far from the center as the two ends.
      if (unit.every((point) => Math.abs(Math.hypot(point[0] - x, point[1] - y) - 1) < 0.02))
        return { quadrant: `${y ? 'top' : 'bottom'}-${x ? 'left' : 'right'}` };
  return null;
}
/** The points of a curve that is smooth all along, or null. */
const smooth = (anchors) =>
  anchors?.length > 2 && anchors.slice(0, -1).every(([, , next]) => next === 1)
    ? anchors.map(([x, y]) => [x, y])
    : null;
function polygonSpec(own, source, place, matrix) {
  const curve = source.curved ? smooth(source.anchors) : null;
  const placed = curve?.map((point) => (matrix ? affinePoint(matrix, point) : point));
  if (placed?.every(Boolean)) {
    const box = polygonBox(placed, place);
    if (box) return own('curve', box);
  }
  const arc = !source.curved && !source.anchors && arcBox(source.rendering_polygon ?? []);
  if (arc) return own('arc', arc);
  const box = polygonBox(source.rendering_polygon, place);
  return box && own('polygon', box);
}

/** How an object lies in its group, from its corners there. */
function layOf(corners) {
  const [from, across, , down] = corners;
  const x = [across[0] - from[0], across[1] - from[1]],
    y = [down[0] - from[0], down[1] - from[1]];
  const angle = Math.round((Math.atan2(x[1], x[0]) * 180) / Math.PI);
  const flip = x[0] * y[1] - x[1] * y[0] < 0;
  const least = (axis) => Math.min(...corners.map((corner) => corner[axis]));
  return {
    width: Math.round(Math.hypot(...x)),
    height: Math.round(Math.hypot(...y)),
    x: Math.round(least(0)),
    y: Math.round(least(1)),
    ...((angle % 360 || flip) && { turn: { angle: (angle + 360) % 360, flip: [false, flip] } }),
  };
}
const boxAround = (points) => {
  const [xs, ys] = [0, 1].map((axis) => points.map((point) => point[axis]));
  const x = Math.min(...xs),
    y = Math.min(...ys);
  return {
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(Math.max(...xs) - x),
    height: Math.round(Math.max(...ys) - y),
  };
};
function memberCurve(content, row, detail) {
  const [from, across, , down] = detail.corners;
  const source = row.source;
  const sizes = source.common?.component_sizes?.original;
  const part = content.hwp5DrawingComponents?.find(
    (item) => item.section === row.section && item.component_node === detail.nodes[0],
  );
  const width = sizes?.width || part?.original_width,
    height = sizes?.height || part?.original_height;
  const stored = content.hwp5CurvePoints?.find(
    (item) => item.section === row.section && item.component_node === detail.nodes[0],
  );
  const { segments } = source;
  const points = segments
    ? [...segments.map(({ x1, y1 }) => [x1, y1]), [segments.at(-1).x2, segments.at(-1).y2]]
    : stored?.raw_points;
  const whole = segments
    ? segments.every(({ kind }) => kind === 'CURVE')
    : stored?.segments.every((mode) => mode === 1);
  if (!points || !(width > 0) || !(height > 0)) return null;
  const placed = points.map(([x, y]) =>
    [0, 1].map(
      (axis) =>
        from[axis] +
        (x / width) * (across[axis] - from[axis]) +
        (y / height) * (down[axis] - from[axis]),
    ),
  );
  const place = boxAround(placed),
    box = polygonBox(placed, place);
  return box && { kind: whole ? 'curve' : 'polygon', box, place };
}
const MEMBERS = [
  ['lines', (row) => [row.lineNode, row.anchorNode]],
  ['ellipses', (row) => [row.source?.node]],
  ['groupCurves', (row) => [row.curveNode]],
  ['polygons', (row) => [row.drawingNode]],
  ['drawings', (row) => [row.drawingNode]],
  ['rectangles', (row) => [row.drawingNode]],
];
const PNG = [0x89, 0x50, 0x4e, 0x47],
  JPEG = [0xff, 0xd8, 0xff];
/** The points of a PNG or JPEG file across and down, or null. */
function pointsOfImage(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes[0] === PNG[0])
    return bytes.length > 24 ? [view.getUint32(16), view.getUint32(20)] : null;
  for (let at = 2; at + 9 < bytes.length && bytes[at] === 0xff; at += 2 + view.getUint16(at + 2)) {
    const mark = bytes[at + 1];
    // The frame of the picture, but for the tables that have marks among them.
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark))
      return [view.getUint16(at + 7), view.getUint16(at + 5)];
  }
  return null;
}
/** The file of a picture, the part of it that shows, and its light. */
function pictureOf(content, editor, { section, pictureNode, crop, imageSource, source }) {
  const bytes =
    content.format === 'hwp5'
      ? readHwp5PictureBytes(editor, section, pictureNode)
      : editor.pictureBytes(section, pictureNode);
  if (![PNG, JPEG].some((mark) => mark.every((byte, at) => bytes[at] === byte))) return null;
  const effects = ['REAL_PIC', 'GRAY_SCALE', 'BLACK_WHITE'];
  const [left, right, top, bottom] = crop?.clip ?? [],
    stored = crop?.imageDimensions ?? [];
  // Files that do not tell the size of a picture count 75 units for each of its points.
  const sides =
    stored[0] > 0 && stored[1] > 0 ? stored : pointsOfImage(bytes)?.map((points) => points * 75);
  if (!sides) return null;
  const whole = left <= 0 && top <= 0 && right >= sides[0] && bottom >= sides[1];
  return {
    bytes,
    crop: right > left && bottom > top && !whole ? [left, top, right, bottom] : null,
    sides,
    light: imageSource
      ? [
          Number(imageSource.brightRaw ?? 0),
          Number(imageSource.contrastRaw ?? 0),
          Math.max(0, effects.indexOf(imageSource.effectRaw)),
        ]
      : [source.brightness, source.contrast, source.effect < 3 ? source.effect : 0],
  };
}
function memberOf(content, editor, detail) {
  const shown = content.pictures?.find(
    (row) => row.section === detail.section && detail.nodes.includes(row.pictureNode),
  );
  if (shown) {
    const picture = detail.corners ? pictureOf(content, editor, shown) : null;
    return picture && { kind: 'picture', place: layOf(detail.corners), picture, lines: null };
  }
  for (const [name, nodesOf] of MEMBERS) {
    const row = content[name]?.find(
      (item) =>
        item.section === detail.section &&
        nodesOf(item)[0] !== undefined &&
        detail.nodes.includes(nodesOf(item)[0]),
    );
    if (!row || !detail.corners) continue;
    const looks = looksOf(content, name, row, detail.nodes[0]);
    if (!looks.stroke) return null;
    if (name === 'groupCurves') {
      const curve = memberCurve(content, row, detail);
      return curve && { ...curve, ...looks, lines: null };
    }
    if (name === 'lines') {
      const place = boxAround(row.endpoints);
      return { kind: 'line', box: lineBox(row, looks.arrows), place, ...looks, lines: null };
    }
    if (name === 'polygons') {
      const place = boxAround(row.source.rendering_polygon);
      const own = (kind, box) => ({ kind, box, place, ...looks, lines: null });
      return polygonSpec(own, { ...row.source, curved: false }, place);
    }
    const place = layOf(detail.corners);
    if (name === 'ellipses') return { kind: 'ellipse', box: {}, place, ...looks, lines: null };
    const lines = linesOf(content, detail.section, detail.nodes[0]);
    return { ...boxSpec(row.source, lines), place, ...looks, lines };
  }
  return null;
}
/** The shapes of a group in the order that they lie on each other. A group in it falls apart. */
function groupOf(content, editor, row) {
  const place = placeOf(row);
  const inside = (parent) =>
    (content.objectDetails ?? [])
      .filter((item) => item.section === row.section && item.parent === parent)
      .flatMap((item) => {
        const own = inside(item.nodes[0]);
        return own.length ? own : [memberOf(content, editor, item)];
      });
  const members = inside(row.containerNode);
  return place && members.length && members.every(Boolean)
    ? { kind: 'group', place, members }
    : null;
}

function linesOf(content, section, node) {
  const rows = content.paragraphs.filter(
    (item) => item.section === section && item.drawingText?.drawingNode === node,
  );
  return selectionLines(
    content,
    rows.map(({ paragraph, text }) => ({ section, paragraph, startUnit: 0, endUnit: text.length })),
  );
}
function boxSpec(source, lines) {
  const corner = source.round_rate ?? source.rectangle_ratio ?? 0;
  return {
    kind: lines ? 'textbox' : 'rectangle',
    box: corner > 0 ? { corner: Math.min(50, corner) } : {},
  };
}
/** The rows of the ellipses of HWP do not tell how they turned. */
function componentTurn(content, section, node) {
  const part = content.hwp5DrawingComponents?.find(
    (item) => item.section === section && item.component_node === node,
  );
  return part
    ? { angle: part.rotation_angle, flip: [1, 2].map((bit) => (part.attributes & bit) !== 0) }
    : {};
}
function shapeOf(content, listed, row, node) {
  // A shape that the text goes around lies on the page as a polygon.
  const name = row.source?.wrappedShape ?? listed;
  const place = placeOf(row),
    looks = looksOf(content, name, row, node),
    { source } = row;
  if (!place || !looks?.stroke) return null;
  const lines = linesOf(content, row.section, node);
  const { angle = 0, flip = [] } =
    source?.rendering ?? source?.common?.rendering ?? componentTurn(content, row.section, node);
  // The points of a line or a polygon have turned already.
  const turned = name !== 'lines' && name !== 'polygons' && (angle % 360 || flip.some(Boolean));
  if (turned) {
    const sides = objectDetail(content, { section: row.section, drawingNode: node })?.sides;
    if (!sides) return null;
    Object.assign(place, {
      width: Math.round(sides[0]),
      height: Math.round(sides[1]),
      turn: { angle: (angle + 360) % 360, flip: [flip[0] === true, flip[1] === true] },
    });
  }
  const own = (kind, box = {}) => ({ kind, box, place, ...looks, lines });
  if (name === 'lines') return own('line', lineBox(row, looks.arrows));
  if (name === 'ellipses')
    return Number(source.geometry?.has_arc_properties ?? 0) ? null : own('ellipse');
  if (name === 'polygons') {
    const matrix = source.anchors && hwpRenderingMatrix(source.rendering?.matrix ?? []);
    return lines ? null : polygonSpec(own, source, place, matrix);
  }
  const { kind, box } = boxSpec(source, lines);
  return own(kind, box);
}

const swapped = (color) => ((color & 255) << 16) | (color & 0xff00) | ((color >>> 16) & 255);
function equationsOf(editor, format) {
  if (format === 'hwp5') {
    const boxes = new Map(editor.equationBoxes(0).map((row) => [row.node, row]));
    return editor.equationSites(0).map(({ equationNode, paragraph, currentUnit }) => {
      const { script, version, font, ...own } = editor.equationSource(0, equationNode, 'with-font');
      return {
        node: equationNode,
        paragraph,
        unit: currentUnit,
        values: {
          script,
          version,
          font,
          baseUnit: own.fontSize,
          baseLine: own.baseline,
          colorRgb: swapped(own.color),
          lineMode: (own.attributes & 1) === 1,
          width: boxes.get(equationNode)?.width,
          height: boxes.get(equationNode)?.height,
        },
      };
    });
  }
  const scripts = new Map(
      editor.equationScripts(0).rows.map((row) => [row.source.node, row.value]),
    ),
    styles = new Map(editor.equationStyles(0).map((row) => [row.node, row]));
  return editor.equationSites(0).map(({ source: { node }, paragraph, anchor_unit: unit }) => {
    const style = styles.get(node);
    const color = /^#[0-9a-f]{6}$/i.test(style?.text_color ?? '') ? rgb(style.text_color) : 0;
    return {
      node,
      paragraph: paragraph - 1,
      unit,
      values: {
        script: scripts.get(node),
        version: 'Equation Version 60',
        font: style?.font,
        baseUnit: Number(style?.base_unit),
        baseLine: Number(style?.base_line),
        colorRgb: color,
        lineMode: style?.line_mode === 'LINE',
        width: Number(style?.source_size?.width),
        height: Number(style?.source_size?.height),
      },
    };
  });
}

/** The node of the shape or the group that stands at `unit` of the first paragraph. */
export function shapeNodeAt(content, unit) {
  const [row] = content.paragraphs;
  const shown = row.sourceOffsets
    ? sourceDisplayPosition(unit, row.sourceOffsets, row.text.length)
    : unit;
  const group = content.containers?.find(
    (item) => item.section === 0 && item.hostParagraph === 0 && item.anchorUnit === shown,
  );
  if (group) return group.containerNode;
  const picture = content.pictures?.find(
    (item) => item.section === 0 && item.paragraph === 0 && item.anchorUnit === shown,
  );
  if (picture) return picture.pictureNode;
  for (const [name, placed] of SHAPES)
    for (const shape of content[name] ?? []) {
      const [node, paragraph, anchor] = placed(shape);
      if (shape.section === 0 && paragraph === 0 && anchor === shown) return node;
    }
  throw Error('ObjectConversionFailed');
}

/**
 * The objects at `units` of the first paragraph, where a copied object stands. `measure` gives the
 * size of an equation that does not say it.
 */
export function describeObjects(content, editor, units, measure) {
  const [row] = content.paragraphs;
  const equations = equationsOf(editor, content.format);
  return units.map((unit) => {
    const equation = equations.find((item) => item.paragraph === 0 && item.unit === unit);
    if (equation) {
      const { values } = equation;
      if (typeof values.script !== 'string' || !(values.baseUnit > 0)) return null;
      const size = values.width > 0 && values.height > 0 ? {} : measure(values);
      return { kind: 'equation', values: { ...values, ...size } };
    }
    const shown = row.sourceOffsets
      ? sourceDisplayPosition(unit, row.sourceOffsets, row.text.length)
      : unit;
    const group = content.containers?.find(
      (item) => item.section === 0 && item.hostParagraph === 0 && item.anchorUnit === shown,
    );
    if (group) return groupOf(content, editor, group);
    for (const [name, placed] of SHAPES)
      for (const shape of content[name] ?? []) {
        const [node, paragraph, anchor] = placed(shape);
        if (shape.section === 0 && paragraph === 0 && anchor === shown)
          return shapeOf(content, name, shape, node);
      }
    return null;
  });
}
