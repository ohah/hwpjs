import { textMeasurement } from './text-measurement.mjs';

/**
 * Whether an object is anchored at one unit of a paragraph. Text is measured character by character,
 * so the question must not read every object of the document each time.
 */
export function anchorUnitLookup(anchors) {
  const byParagraph = new Map();
  for (const { section, paragraph, anchorUnit } of anchors) {
    const units = byParagraph.get(paragraph);
    if (units) units.push([section, anchorUnit]);
    else byParagraph.set(paragraph, [[section, anchorUnit]]);
  }
  return (paragraph, unit) =>
    byParagraph
      .get(paragraph.paragraph)
      ?.some(([section, anchorUnit]) => section === paragraph.section && anchorUnit === unit) ===
    true;
}

/** Objects drawn elsewhere keep their line height but take no width in the text. */
export function measureWithoutAnchors(measure, anchors, inner = measure) {
  const anchored = anchorUnitLookup(anchors);
  return (text, paragraph, unit, kind) =>
    kind === 'text' && anchored(paragraph, unit)
      ? { width: 0, height: textMeasurement(measure('', paragraph, unit, kind)).height }
      : inner(text, paragraph, unit, kind);
}
