import { withParagraphFlowReuse } from './paragraph-flow-reuse.mjs';
import { pictureMeasureDependency } from './picture-measure-dependency.mjs';
import { picturePositionKey } from './picture-inline.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { inlinePictureBox } from './inline-picture-box.mjs';

export function pictureTextMeasure(inlineIndex, floatingPictures, measure) {
  const floating = new Set(
    floatingPictures.map((p) => picturePositionKey(p.section, p.paragraph, p.anchorUnit)),
  );
  return withParagraphFlowReuse(
    measure,
    (text, paragraph, unit, kind) => {
      // Page numbers can reuse a body paragraph's offsets for ordinary letters.
      // The displayed text of a real anchor may already be a diamond.
      if (kind !== 'text' || text === '' || paragraph.text?.[unit] !== '\ufffc')
        return measure(text, paragraph, unit, kind);
      const key = picturePositionKey(paragraph.section, paragraph.paragraph, unit);
      const item = inlineIndex.get(key);
      if (item) {
        // Large text makes a high line even where only a picture stands in it.
        const text = textMeasurement(measure('', paragraph, unit, kind)).height;
        const box = inlinePictureBox(item);
        return {
          width: box.width,
          height: Math.max(text, box.height),
          spacingBasisHeight: item.affectLineSpacing === true ? Math.max(text, box.height) : text,
        };
      }
      if (floating.has(key))
        return { width: 0, height: textMeasurement(measure('', paragraph, unit, kind)).height };
      return measure(text, paragraph, unit, kind);
    },
    () =>
      inlineIndex.size + floating.size > 256
        ? Symbol('PictureFlowDependencyBudget')
        : pictureMeasureDependency(inlineIndex, floating),
  );
}
