import { drawingFillPlan } from './drawing-fill-plan.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';
import { selectionLines } from './styled-clipboard.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';

/**
 * What an equation, a picture or a simple shape is, without the words of one format. Null for an
 * object that only its own format can hold: a chart, a group, a curve or something turned.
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
  const rendering = own('rendering');
  if (rendering && (rendering.angle || rendering.flip?.some(Boolean))) return null;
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

function shapeOf(content, name, row, node) {
  const place = placeOf(row),
    looks = looksOf(content, name, row, node),
    { source } = row;
  if (!place || !looks?.stroke) return null;
  const rows = content.paragraphs.filter(
    (item) => item.section === row.section && item.drawingText?.drawingNode === node,
  );
  const lines = selectionLines(
    content,
    rows.map(({ section, paragraph, text }) => ({
      section,
      paragraph,
      startUnit: 0,
      endUnit: text.length,
    })),
  );
  const own = (kind, box = {}) => ({ kind, box, place, ...looks, lines });
  if (name === 'lines') return own('line', lineBox(row, looks.arrows));
  if (name === 'ellipses')
    return Number(source.geometry?.has_arc_properties ?? 0) ? null : own('ellipse');
  if (name === 'polygons') {
    const box = polygonBox(source.rendering_polygon, place);
    return box && !lines ? own('polygon', box) : null;
  }
  const corner = source.round_rate ?? source.rectangle_ratio ?? 0;
  return own(lines ? 'textbox' : 'rectangle', corner > 0 ? { corner: Math.min(50, corner) } : {});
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
    for (const [name, placed] of SHAPES)
      for (const shape of content[name] ?? []) {
        const [node, paragraph, anchor] = placed(shape);
        if (shape.section === 0 && paragraph === 0 && anchor === shown)
          return shapeOf(content, name, shape, node);
      }
    return null;
  });
}
