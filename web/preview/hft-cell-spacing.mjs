import { externalHftDotum } from './character-font-display.mjs';
import { characterSpacingDelta } from './character-spacing-arithmetic.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

// HCRDotum widths in the Mac viewer's print output.
export const dotumNumericMarks = Object.freeze({ '-': 0.466, ',': 0.258, '.': 0.27 });

// Mac Viewer measures regular HFT digits and syllables in four-unit steps.
// A negative gap moves the next letter, but cannot make the previous one narrower.
export function hftCellSpacing(format, sourceAt, metrics, shape, { text, unit }, width) {
  const percent = metrics.spacingPercent(shape.id, text, unit);
  const ch = text[unit];
  if (
    !Number.isInteger(percent) ||
    percent < -50 ||
    percent > 0 ||
    !Number.isInteger(shape.height) ||
    shape.height <= 0 ||
    shape.bold !== false ||
    shape.italic !== false
  )
    return null;
  // The fixed-width space is a control. Its quarter em belongs to the
  // run even when the document assigns a different font to OTHER.
  const source = ch === '\u2007' ? sourceAt(shape.id, '가', 0) : sourceAt(shape.id, text, unit);
  if (!externalHftDotum(format, source)) return null;
  const em = /[가-힣]/u.test(ch)
    ? 1
    : /[0-9]/.test(ch)
      ? 0.55
      : ch === ' '
        ? 0.5
        : ch === '\u2007'
          ? 0.25
          : (dotumNumericMarks[ch] ?? 0);
  const units = shape.height * em;
  // Do not infer a document width from a Canvas fallback or a stretched glyph.
  if (units < 4 || Math.abs(width - hwpUnitPixels(units)) > 1e-6) return null;
  const steps = dotumNumericMarks[ch] ? Math.round(units / 4) : Math.floor(units / 4);
  const delta = characterSpacingDelta(steps, percent);
  if (delta === null) return null;
  return {
    width: hwpUnitPixels(steps * 4),
    advance: hwpUnitPixels((steps + delta) * 4),
  };
}
