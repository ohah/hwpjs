import { wholeParagraph } from './paragraph-slice.mjs';

/**
 * A page number, a section setting or a field mark shows nothing in the text, but its line is as
 * high as the character shape that the mark has: 18 of 18 saved lines with a mark larger than the
 * text. The paragraph keeps the marks that are larger than some letter of it.
 */
export function attachControlShapes(content) {
  const marked = new Map(
    (content.paragraphFlows ?? [])
      .filter((flow) => flow.control_shapes?.length)
      .map((flow) => [`${flow.section}:${flow.paragraph}`, flow.control_shapes]),
  );
  if (!marked.size) return content;
  const heights = new Map((content.characterShapes ?? []).map(({ id, height }) => [id, height]));
  for (const paragraph of content.paragraphs) {
    const marks = marked.get(`${paragraph.section}:${paragraph.paragraph}`);
    if (!marks || !paragraph.text) continue;
    const smallest = Math.min(
      ...(paragraph.characterRanges ?? [])
        .filter(({ start, end }) => end > start)
        .map(({ charShapeId }) => heights.get(charShapeId) ?? 0),
    );
    const larger = marks
      .map(({ unit, char_shape_id }) => ({ unit, charShapeId: char_shape_id }))
      .filter(({ charShapeId }) => heights.get(charShapeId) > smallest);
    if (larger.length) paragraph.controlShapes = larger;
  }
  return content;
}

/** The height that the marks before the characters from `start` to `end` give their line, or 0. */
export function controlHeight(fontHeight, paragraph, start, end) {
  if (!paragraph?.controlShapes) return 0;
  const { length } = wholeParagraph(paragraph).text;
  let height = 0;
  for (const mark of paragraph.controlShapes)
    if (mark.unit >= start && (mark.unit < end || (end === length && mark.unit >= length)))
      height = Math.max(height, fontHeight(markText(mark, paragraph), 0));
  return height;
}

const texts = new WeakMap();
/** One character in the shape of the mark, for the function that knows how large a shape is. */
function markText(mark, { section, tableCell, drawingText }) {
  let text = texts.get(mark);
  if (!text) {
    const characterRanges = [{ start: 0, end: 1, charShapeId: mark.charShapeId }];
    text = { section, tableCell, drawingText, text: ' ', characterRanges };
    texts.set(mark, text);
  }
  return text;
}
