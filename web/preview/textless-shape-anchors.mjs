import { inlineShapeBox } from './inline-shape-box.mjs';
import { textMeasurement } from './text-measurement.mjs';

const place = (row) => `${row.section}:${row.paragraph}:${row.anchorUnit}`;

/** The placement of a line under the names that the other shapes use. */
export function lineShapeSource({ geometry, flow }) {
  return {
    geometry: {
      width: geometry.width,
      height: geometry.height,
      width_relative: geometry.widthRelative,
      height_relative: geometry.heightRelative,
      treat_as_character: geometry.treatAsCharacter,
    },
    flow: { text_wrap: flow?.textWrap, outside_margins: flow?.outsideMargins },
  };
}

/** Lines and textless rectangles by the place and node of their marks. */
function* textlessShapes(content) {
  for (const line of content.lines ?? [])
    if (
      !line.groupContext &&
      line.anchorNode !== undefined &&
      (content.format !== 'hwpx' || line.anchorNode === line.lineNode) &&
      ['located', 'reference_located'].includes(line.state) &&
      !line.placementError &&
      line.placement?.geometry
    )
      yield { ...line, node: line.anchorNode, line, source: lineShapeSource(line.placement) };
  const withText = new Set(
    (content.drawings ?? []).map((row) => `${row.section}:${row.drawingNode}`),
  );
  for (const row of content.rectangles ?? [])
    if (
      row.source?.group_context === null &&
      !withText.has(`${row.section}:${row.drawingNode}`) &&
      row.source.geometry
    )
      yield { ...row, paragraph: row.hostParagraph, node: row.anchorNode };
}

/** The boxes of the shapes that stand in a line of the text, by the places of their marks. */
export function inlineTextlessShapes(content) {
  const boxes = new Map();
  for (const shape of textlessShapes(content)) {
    const box = inlineShapeBox(shape.source);
    if (box) boxes.set(place(shape), box);
  }
  // The page flow already gave an ellipse its place, at the top of the line.
  for (const { section, source } of content.ellipses ?? []) {
    const box = source?.common?.group_context === null && inlineShapeBox(source.common);
    if (box)
      boxes.set(`${section}:${source.owner.paragraph - 1}:${source.owner.anchor_unit}`, {
        ...box,
        fixed: true,
      });
  }
  return boxes;
}

/**
 * The body without the lines and textless rectangles that the painter places by their marks. A
 * shape in front of or behind the text takes no room, and one that is treated as a character takes
 * the room of its box in the line. Null when nothing can leave.
 */
export function withoutTextlessShapes(content) {
  if (!(content.lines?.length || content.rectangles?.length) || content.lineErrors?.length)
    return null;
  // The plain body already goes around the layered shapes. Only their marks take no width.
  const composed =
    ['tables', 'pictures', 'drawings', 'containers'].some((key) => content[key]?.length) ||
    content.paragraphFlows?.some((flow) => ['footnote', 'endnote'].includes(flow.host));
  const paragraphs = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row]),
  );
  const known = new Set(
      [...(content.floatingDrawingAnchors ?? []), ...(content.inlineObjectAnchors ?? [])].map(
        place,
      ),
    ),
    floating = [],
    inline = [],
    boxes = new Map(),
    marks = new Set(),
    lines = new Set();
  for (const shape of textlessShapes(content)) {
    const { section, paragraph, anchorUnit, node, source } = shape,
      host = paragraphs.get(`${section}:${paragraph}`);
    if (host?.text?.[anchorUnit] !== '\ufffc' || host.clipped) continue;
    const box = inlineShapeBox(source);
    const inner = Boolean(host.drawingText || host.drawingCaption);
    if (inner && !box) continue;
    // A cell line needs the validated attachment used by the page painter.
    const layered =
      (!(shape.line && host.tableCell) ||
        (content.format === 'hwp5' &&
          content.floatingDrawingAnchors?.some(
            (a) => a.cellLine && a.node === node && place(a) === place(shape),
          ))) &&
      source.geometry.treat_as_character === false &&
      [2, 3].includes(source.flow?.text_wrap);
    if (!box && !layered) continue;
    const key = place(shape);
    if (!box) marks.add(key);
    if (!box && !composed) continue;
    if (shape.line) lines.add(shape.line);
    if (known.has(key)) continue;
    known.add(key);
    if (box) boxes.set(key, box);
    // A cell and a box measure their own lines, and only the shapes count there.
    if (box && (host.tableCell || inner)) continue;
    (box ? inline : floating).push({
      section,
      paragraph,
      anchorUnit,
      node,
      ...(box ? { placedLater: true } : {}),
    });
  }
  if (!floating.length && !boxes.size && !lines.size && !marks.size) return null;
  const lineNodes = new Set([...lines].map((line) => `${line.section}:${line.anchorNode}`));
  return {
    content: {
      ...content,
      ...(content.lines && { lines: content.lines.filter((line) => !lines.has(line)) }),
      ...(content.hwp5Drawings && {
        hwp5Drawings: content.hwp5Drawings.filter(
          (row) => !lineNodes.has(`${row.section}:${row.componentNode}`),
        ),
      }),
      floatingDrawingAnchors: [...(content.floatingDrawingAnchors ?? []), ...floating],
      ...(inline.length && {
        inlineObjectAnchors: [...(content.inlineObjectAnchors ?? []), ...inline],
      }),
    },
    measure: (measure) => (text, paragraph, unit, kind) => {
      if (kind !== 'text' || text === '') return measure(text, paragraph, unit, kind);
      const key = `${paragraph.section}:${paragraph.paragraph}:${unit}`,
        box = boxes.get(key);
      if (!box && !marks.has(key)) return measure(text, paragraph, unit, kind);
      const { height } = textMeasurement(measure('', paragraph, unit, kind));
      return box
        ? // The line is never lower than its text, even with nothing but a thin shape in it.
          { width: box.width, height: Math.max(box.height, height), spacingBasisHeight: height }
        : { width: 0, height };
    },
  };
}
