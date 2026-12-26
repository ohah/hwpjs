import { drawingAxisGeometry } from './drawing-axis-geometry.mjs';
import { drawingColumnContext } from './drawing-column-context.mjs';
import { layoutDrawingText } from './drawing-text-layout.mjs';
import { projectHwp5ColumnFlow } from './hwp5-column-flow.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { inlineShapeBoxes, measureInlineShapes } from './inline-shape-measure.mjs';
import { liftListTables } from './list-tables.mjs';

const at = (section, number) => `${section}:${number}`;
const baselines = new WeakMap(),
  known = new WeakMap();

/** The paragraphs of each text box, by its drawing. */
function boxesOf(content) {
  const boxes = new Map();
  for (const row of content.paragraphs ?? []) {
    if (!row.drawingText) continue;
    const key = at(row.section, row.drawingText.drawingNode);
    const rows = boxes.get(key);
    if (rows) rows.push(row);
    else boxes.set(key, [row]);
  }
  return boxes;
}

/** What decides how high the text of a box is, as one string. */
function describer(content, shapes = inlineShapeBoxes(content)) {
  const heights = new Map((content.characterShapes ?? []).map((shape) => [shape.id, shape.height]));
  const pictures = new Map();
  for (const { section, paragraph, hostParagraph, geometry } of content.pictures ?? []) {
    const key = at(section, hostParagraph ?? paragraph);
    pictures.set(key, `${pictures.get(key) ?? ''}${geometry?.width}x${geometry?.height} `);
  }
  for (const [place, { width, height }] of shapes) {
    const key = place.slice(0, place.lastIndexOf(':'));
    pictures.set(key, `${pictures.get(key) ?? ''}${width}x${height} `);
  }
  return (rows) =>
    rows
      .map((row) =>
        [
          row.text,
          ...(row.characterRanges ?? [])
            .filter((range) => range.end > range.start || !row.text)
            .map((range) => `${range.start} ${heights.get(range.charShapeId)}`),
          pictures.get(at(row.section, row.paragraph)) ?? '',
        ].join('\u0001'),
      )
      .join('\u0002');
}

/**
 * Keeps the text that each box had when the document was opened, as long as the file has its
 * lines. The height in the file fits that text, whatever this host measures.
 */
export function withOpenedTextBoxes(editor, content) {
  if (!editor || !content?.paragraphs || content.window || content.limited || content.viewKind)
    return content;
  let opened = baselines.get(editor);
  if (!opened) {
    const unlaid = new Set(
      (content.paragraphFlows ?? content.currentParagraphFlows ?? [])
        .filter((flow) => flow.stored_lines === false)
        .map((flow) => at(flow.section, flow.paragraph)),
    );
    const describe = describer(content);
    opened = [...boxesOf(content).values()]
      .filter((rows) => !rows.some((row) => unlaid.has(at(row.section, row.paragraph))))
      .map(describe);
    baselines.set(editor, opened);
  }
  // A document without boxes stays as it was, so that typing takes the short way.
  if (content.drawings?.length) content.openedTextBoxes = opened;
  return content;
}

const stretch = (points, factor) => points?.map(([x, y]) => [x, Math.round(y * factor)]);
const taller = (source, height) => {
  const factor = height / source.geometry.height;
  return {
    ...source,
    geometry: { ...source.geometry, height },
    ...(source.rectangle && {
      rectangle: { ...source.rectangle, points: stretch(source.rectangle.points, factor) },
    }),
    rendering_corners: stretch(source.rendering_corners, factor),
  };
};

function columnFlows(content) {
  if (content.paragraphFlows) return content.paragraphFlows;
  try {
    return projectHwp5ColumnFlow(content, {
      tableCells: Boolean(content.tables?.length),
      pageAreas: true,
      notes: true,
      captions: true,
      drawings: true,
    });
  } catch {
    // The page layout tells why these columns are not known.
    return [];
  }
}

/**
 * Edited text pushes the lower edge of its box down, as in Hangul. A box with a protected size,
 * a turned or grouped one, and one with several columns keeps its height. The file keeps the old
 * height and has no lines for this text, so that Hangul sets both again when it opens it.
 */
export function growTextBoxes(content, measure, maxRows = 20000) {
  const { openedTextBoxes: opened, drawings } = content;
  if (!opened || content.window || content.limited || !drawings?.length) return content;
  let texts = known.get(opened);
  if (!texts) known.set(opened, (texts = new Set(opened)));
  const boxes = boxesOf(content),
    shapes = inlineShapeBoxes(content),
    describe = describer(content, shapes),
    heights = new Map();
  let inner = null,
    flows = null;
  for (const drawing of drawings) {
    const { source } = drawing,
      key = at(drawing.section, drawing.drawingNode),
      rows = boxes.get(key);
    if (
      !rows ||
      !source?.text?.margin_present ||
      source.text.text_direction !== 0 ||
      source.group_context != null ||
      source.size_protected === true ||
      source.geometry?.height_relative !== 2 ||
      !drawingAxisGeometry(source) ||
      rows.some((row) => row.clipped || row.tableCell) ||
      texts.has(describe(rows))
    )
      continue;
    flows ??= columnFlows(content);
    const columns = drawingColumnContext(drawing, rows, flows);
    if (columns.state !== 'selected' || (columns.declaration?.count ?? 1) !== 1) continue;
    // Tables and shapes in the text take the room of their lines.
    inner ??= measureInlineShapes(
      shapes,
      liftListTables(content, measure, maxRows)?.measure ?? measure,
    );
    const [, , top, bottom] = source.text.margins,
      text = layoutDrawingText(
        drawing,
        rows,
        columns.declaration,
        {
          x: 0,
          y: 0,
          width: hwpUnitPixels(source.geometry.width),
          height: hwpUnitPixels(top + bottom + 1),
        },
        inner,
        { maxRows, compactLines: true, overflow: 'extend-last-column' },
      );
    if (text.state !== 'placed') continue;
    const height = top + bottom + Math.ceil(text.textBounds.height / hwpUnitPixels(1) - 0.01);
    if (height > source.geometry.height) heights.set(key, height);
  }
  if (!heights.size) return content;
  const grown = (rows, nodeOf, change) =>
    rows?.map((row) => {
      const height = heights.get(at(row.section, nodeOf(row)));
      return height === undefined ? row : change(row, height);
    });
  const drawn = (rows) =>
    grown(
      rows,
      (row) => row.drawingNode,
      (row, height) => ({ ...row, source: taller(row.source, height) }),
    );
  const next = { ...content, drawings: drawn(drawings) };
  if (content.rectangles) next.rectangles = drawn(content.rectangles);
  // HWP5 keeps the height of a shape in several records, and the layout reads them again.
  const component = (row) => row.component_node ?? row.componentNode;
  const stretched = (source, height, factor) => ({
    ...source,
    ...(source.height !== undefined && { height }),
    current_height: Math.round(source.current_height * factor),
    original_height: Math.round(source.original_height * factor),
  });
  const factors = new Map(
    (content.hwp5Drawings ?? []).map((row) => [
      at(row.section, row.componentNode),
      (height) => height / row.source.height,
    ]),
  );
  const factor = (row, height) => factors.get(at(row.section, component(row)))?.(height) ?? 1;
  const records = {
    hwp5Drawings: (row, height) => ({
      ...row,
      source: stretched(row.source, height, factor(row, height)),
    }),
    hwp5DrawingComponents: (row, height) => stretched(row, height, factor(row, height)),
    hwp5DrawingGeometry: (row, height) => ({
      ...row,
      source: { ...row.source, geometry: { ...row.source.geometry, height } },
    }),
    hwp5DrawingCorners: (row, height) => ({
      ...row,
      points: stretch(row.points, factor(row, height)),
      ...(row.raw_points && { raw_points: stretch(row.raw_points, factor(row, height)) }),
    }),
  };
  for (const [name, change] of Object.entries(records))
    if (content[name]) next[name] = grown(content[name], component, change);
  return next;
}
