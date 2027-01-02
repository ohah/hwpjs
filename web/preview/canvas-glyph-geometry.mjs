import { horizontalGlyphWidth, paintHorizontalGlyph } from './glyph-horizontal-scale.mjs';
import { compositionInkMetrics, paintComposition } from './character-composition-paint.mjs';

const WIDEST_MARK = 1.25;
const STRETCHED = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}─-▟]/u;
/** Brackets and quotes that open stand at the right of their room, and those that close at the left. */
const markSide = (mark) =>
  /[\p{Ps}\p{Pi}]/u.test(mark) ? 1 : /[\p{Pe}\p{Pf},.:;、。，．]/u.test(mark) ? 0 : 0.5;

// The exact same source-width calibration is used for measurement and paint.
// Vertical metrics remain those of the actual Canvas font, not an outline claim.
export function canvasGlyphGeometry(ctx, fontAt, paragraph, unit, kind, text, measureText) {
  const projection = fontAt.displayGlyph?.(paragraph, unit, kind, text) ?? null;
  if (projection?.dots || projection?.seal || projection?.boxed || projection?.composed) {
    const metrics = projection.composed
      ? compositionInkMetrics(projection.composed.em, projection.composed.room)
      : projection.dots
        ? dottedInkMetrics(projection)
        : projection.boxed
          ? boxedInkMetrics(projection.boxed.em)
          : sealInkMetrics(projection.seal);
    const scale = fontAt.horizontalScale(paragraph, unit, kind);
    return {
      dots: projection.dots,
      seal: projection.seal,
      ...(projection.boxed ? { boxed: projection.boxed } : {}),
      ...(projection.composed ? { composed: projection.composed } : {}),
      metrics,
      horizontalScale: scale,
      calibration: 1,
      measured: true,
      width: horizontalGlyphWidth(projection.width, scale),
    };
  }
  const glyphText = projection?.text ?? text;
  const metrics = measureText ? measureText(glyphText) : ctx.measureText(glyphText),
    scale = fontAt.horizontalScale(paragraph, unit, kind);
  const measured = projection?.width ?? fontAt.measuredWidth?.(paragraph, unit, kind, text) ?? null;
  if (measured !== null && (!Number.isFinite(measured) || measured <= 0))
    throw new RangeError('InvalidMeasuredFontWidth');
  const candidate = measured !== null && metrics.width > 0 ? measured / metrics.width : 1;
  const calibrated =
    measured !== null &&
    metrics.width > 0 &&
    Number.isFinite(candidate) &&
    candidate >= 0.125 &&
    candidate <= 8;
  // A letter of another font is drawn a little wider or narrower to fill its room. A mark that needs
  // much more than that is not stretched. It stands where a mark of a full square has its ink.
  const placed = calibrated && candidate > WIDEST_MARK && !STRETCHED.test(glyphText);
  const calibration = calibrated && !placed ? candidate : 1;
  return {
    ...(projection ? { paintText: projection.text } : {}),
    ...(placed ? { offset: (measured - metrics.width) * markSide(glyphText) } : {}),
    metrics,
    horizontalScale: scale,
    calibration,
    measured: calibrated,
    width: horizontalGlyphWidth(calibrated ? measured : metrics.width, scale),
  };
}

// With textBaseline='top', fallback fonts can draw above the requested
// origin even though the row already reserved the full measured ink height.
// Use only that reserved space. Leave oversized or unmeasured glyphs to the
// existing containment checks.
export function cellGlyphTopOffset(metrics, textHeight, fontHeight) {
  const { actualBoundingBoxAscent: above, actualBoundingBoxDescent: below } = metrics;
  const ink = above + below;
  return above > 0 &&
    below > 0 &&
    ink > fontHeight &&
    Number.isFinite(textHeight) &&
    ink <= textHeight
    ? above
    : 0;
}

export function paintCanvasGlyph(ctx, geometry, x, y, paint) {
  if (
    !Number.isFinite(geometry.calibration) ||
    geometry.calibration < 0.125 ||
    geometry.calibration > 8
  )
    throw new RangeError('InvalidMeasuredFontWidth');
  return paintHorizontalGlyph(ctx, geometry.horizontalScale, x, y, (px, py) => {
    if (geometry.dots) {
      const { count, left, top, size, step, span = size } = geometry.dots;
      if (geometry.dots.round) {
        const radius = size / 2;
        ctx.beginPath();
        ctx.arc(px + left + radius, py + top + radius, radius, 0, 2 * Math.PI);
        ctx.fill();
        return true;
      }
      const { verticalStep = 0, turn = 0 } = geometry.dots;
      for (let i = 0; i < count; i++)
        ctx.fillRect(px + left + i * step, py + top + i * verticalStep, span, size);
      if (turn)
        ctx.fillRect(
          px + left + span - size,
          py + top + (turn < 0 ? turn : size),
          size,
          Math.abs(turn),
        );
      return true;
    }
    if (geometry.seal) return paintSeal(ctx, px, py, geometry.seal);
    if (geometry.boxed) return paintBoxed(ctx, px, py, geometry.boxed);
    if (geometry.composed) return paintComposition(ctx, px, py, geometry.composed);
    if (geometry.calibration === 1)
      return paint(px + (geometry.offset ?? 0), py, geometry.paintText);
    ctx.save();
    try {
      ctx.translate(px, py);
      ctx.scale(geometry.calibration, 1);
      return paint(0, 0, geometry.paintText);
    } finally {
      ctx.restore();
    }
  });
}

function dottedInkMetrics({
  width,
  dots: { count, left, top, size, step, span = size, verticalStep = 0, turn = 0 },
}) {
  return {
    width,
    actualBoundingBoxLeft: -left,
    actualBoundingBoxRight: left + (count - 1) * step + span,
    actualBoundingBoxAscent: -(top + Math.min(0, turn)),
    actualBoundingBoxDescent: top + (count - 1) * verticalStep + size + Math.max(0, turn),
  };
}

function boxedInkMetrics(em) {
  return {
    width: em,
    actualBoundingBoxLeft: -0.05 * em,
    actualBoundingBoxRight: 0.95 * em,
    actualBoundingBoxAscent: 0,
    actualBoundingBoxDescent: 0.92 * em,
  };
}

function paintBoxed(ctx, x, y, { digit, em }) {
  const line = Math.max(0.5, 0.04 * em);
  ctx.save();
  try {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineJoin = 'miter';
    ctx.setLineDash([]);
    ctx.lineWidth = line;
    ctx.strokeRect(
      x + 0.05 * em + line / 2,
      y + 0.02 * em + line / 2,
      0.9 * em - line,
      0.9 * em - line,
    );
    ctx.font = `${0.82 * em}px "Times New Roman", serif`;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'center';
    ctx.fillText(digit, x + em / 2, y + 0.76 * em);
    return true;
  } finally {
    ctx.restore();
  }
}

function sealInkMetrics(em) {
  return {
    width: em,
    actualBoundingBoxLeft: -0.048 * em,
    actualBoundingBoxRight: 0.948 * em,
    actualBoundingBoxAscent: 0.0444 * em,
    actualBoundingBoxDescent: 0.8506 * em,
  };
}

function paintSeal(ctx, x, y, em) {
  // Approximate the circled 인 with geometric strokes at the source's one-em advance.
  ctx.save();
  try {
    ctx.strokeStyle = ctx.fillStyle;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.setLineDash([]);
    ctx.lineWidth = 0.028 * em;
    ctx.beginPath();
    ctx.ellipse(x + 0.498 * em, y + 0.4031 * em, 0.436 * em, 0.4335 * em, 0, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.lineWidth = 0.039 * em;
    ctx.beginPath();
    ctx.ellipse(x + 0.349 * em, y + 0.316 * em, 0.153 * em, 0.126 * em, 0, 0, 2 * Math.PI);
    ctx.moveTo(x + 0.713 * em, y + 0.061 * em);
    ctx.lineTo(x + 0.713 * em, y + 0.581 * em);
    ctx.moveTo(x + 0.395 * em, y + 0.558 * em);
    ctx.lineTo(x + 0.395 * em, y + 0.731 * em);
    ctx.lineTo(x + 0.758 * em, y + 0.731 * em);
    ctx.stroke();
    return true;
  } finally {
    ctx.restore();
  }
}
