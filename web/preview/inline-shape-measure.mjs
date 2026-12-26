import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';
import { inlineShapeBox } from './inline-shape-box.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { inlineTextlessShapes } from './textless-shape-anchors.mjs';

const picture = 0x24706963,
  ole = 0x246f6c65,
  group = 0x24636f6e;

/** The boxes of all shapes that stand in a line, by section, paragraph and unit of their marks. */
export function inlineShapeBoxes(content) {
  const boxes = inlineTextlessShapes(content);
  const add = (section, paragraph, unit, source) => {
    const box = inlineShapeBox(source);
    if (box) boxes.set(`${section}:${paragraph}:${unit}`, box);
  };
  for (const { section, hostParagraph, anchorUnit, source } of content.drawings ?? [])
    if (source?.group_context === null && !source.caption)
      add(section, hostParagraph, anchorUnit, source);
  // The page layout makes the other lists of an HWP5 file from these roots later.
  for (const { section, hostParagraph, anchorUnit, source } of content.hwp5Drawings ?? []) {
    if ([picture, ole, group].includes(source?.kind_id)) continue;
    try {
      add(section, hostParagraph, anchorUnit, hwp5DrawingGeometry(source));
    } catch {
      // A shape of unknown size takes no room.
    }
  }
  return boxes;
}

/** Gives the mark of each shape the room of its box. */
export const measureInlineShapes = (boxes, measure) => (text, paragraph, unit, kind) => {
  const box =
    kind === 'text' &&
    text !== '' &&
    boxes.get(`${paragraph.section}:${paragraph.paragraph}:${unit}`);
  if (!box) return measure(text, paragraph, unit, kind);
  const { height } = textMeasurement(measure('', paragraph, unit, kind));
  return { width: box.width, height: Math.max(box.height, height), spacingBasisHeight: height };
};
