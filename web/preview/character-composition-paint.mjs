// Characters laid over each other or inside a frame. The result is one letter wide.
import { paintOldHangul } from './old-hangul-glyph.mjs';

// Fonts of Hancom Office have pieces that make a number in a circle or a square together: one to
// nine, then the first digits of two and then their second digits. Sample documents count on
// after the ninth item with them.
const numberSeries = [
  { first: 0xf0280, frame: 'SHAPE_CIRCLE' },
  { first: 0xf02b1, frame: 'SHAPE_RECTANGLE' },
];

function framedNumber(text) {
  let frame = null,
    digits = '';
  for (const character of text) {
    const code = character.codePointAt(0),
      series = numberSeries.find(({ first }) => code >= first && code < first + 28);
    if (!series || (frame && frame !== series.frame)) return null;
    frame = series.frame;
    const place = code - series.first;
    digits += place < 9 ? place + 1 : place < 18 ? place - 8 : place - 18;
  }
  return frame ? { frame, text: digits } : null;
}

/** What to draw for one composition in a letter of this size. */
export function compositionPlan({ text, frame, sizeSteps, overlap }, em) {
  const number = framedNumber(text);
  const shape = number?.frame ?? (frame === 'CHAR' ? null : frame),
    // Without a frame there is nothing for the characters to be smaller than.
    scale = number ? 0.82 : shape ? Math.min(1, Math.max(0.2, 1 + sizeSteps / 10)) * 0.9 : 1;
  return {
    em,
    frame: shape,
    letters: number ? [number.text] : overlap ? [...text] : text ? [text] : [],
    size: em * scale,
  };
}

export const compositionInkMetrics = (em, room = 1) => ({
  width: em * room,
  actualBoundingBoxLeft: -0.05 * em,
  actualBoundingBoxRight: (room - 0.05) * em,
  actualBoundingBoxAscent: 0,
  actualBoundingBoxDescent: 0.92 * em,
});

function framePath(ctx, frame, { left, top, right, bottom }) {
  const width = right - left,
    height = bottom - top,
    x = left + width / 2,
    y = top + height / 2,
    lines = (points) => {
      points.forEach(([px, py], index) => (index ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.closePath();
    };
  ctx.beginPath();
  if (frame.endsWith('CIRCLE') || frame === 'SHAPE_LIGHT') {
    const radius = (Math.min(width, height) / 2) * (frame === 'SHAPE_LIGHT' ? 0.72 : 1);
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (frame === 'SHAPE_LIGHT')
      for (let ray = 0; ray < 8; ray++) {
        const [cos, sin] = [Math.cos((ray * Math.PI) / 4), Math.sin((ray * Math.PI) / 4)];
        ctx.moveTo(x + cos * radius * 1.12, y + sin * radius * 1.12);
        ctx.lineTo(x + cos * radius * 1.38, y + sin * radius * 1.38);
      }
  } else if (frame.endsWith('TRIANGLE') || frame === 'SHAPE_REVERSAL_TIRANGLE')
    lines([
      [x, top],
      [right, bottom],
      [left, bottom],
    ]);
  else if (frame.endsWith('RHOMBUS'))
    lines([
      [x, top],
      [right, y],
      [x, bottom],
      [left, y],
    ]);
  else if (frame === 'SHAPE_ROUNDED_RECTANGLE') ctx.roundRect(left, top, width, height, width / 5);
  else ctx.rect(left, top, width, height);
}

/** A key of the keyboard, with its name in a rounded frame. */
function paintKey(ctx, x, y, { em, key, room }) {
  ctx.save();
  try {
    ctx.setLineDash([]);
    ctx.lineWidth = Math.max(0.5, 0.05 * em);
    ctx.strokeStyle = ctx.fillStyle;
    ctx.beginPath();
    ctx.roundRect(x + 0.06 * em, y + 0.08 * em, (room - 0.12) * em, 0.82 * em, 0.14 * em);
    ctx.stroke();
    ctx.font = `${0.68 * em}px "Helvetica Neue", Arial, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(key, x + (room / 2) * em, y + 0.72 * em, (room - 0.3) * em);
    return true;
  } finally {
    ctx.restore();
  }
}

export function paintComposition(ctx, x, y, plan) {
  const { em, frame, letters, size, syllable } = plan;
  if (syllable) return paintOldHangul(ctx, x, y, syllable, em);
  if (plan.key) return paintKey(ctx, x, y, plan);
  const color = ctx.fillStyle,
    reversed = frame?.includes('REVERSAL') === true,
    line = Math.max(0.5, (frame?.includes('THICK') ? 0.08 : 0.04) * em),
    inset = reversed ? 0 : line / 2;
  ctx.save();
  try {
    if (frame) {
      ctx.setLineDash([]);
      ctx.lineJoin = frame.includes('CIRCULATE') ? 'round' : 'miter';
      ctx.lineWidth = line;
      framePath(ctx, frame, {
        left: x + 0.05 * em + inset,
        top: y + 0.02 * em + inset,
        right: x + 0.95 * em - inset,
        bottom: y + 0.92 * em - inset,
      });
      if (reversed) ctx.fill();
      else {
        ctx.strokeStyle = color;
        ctx.stroke();
      }
    }
    ctx.font = ctx.font.replace(/(\d+(?:\.\d+)?)px/u, `${size}px`);
    ctx.fillStyle = reversed ? '#ffffff' : color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    const low = frame?.includes('TRIANGLE') || frame === 'SHAPE_REVERSAL_TIRANGLE',
      middle = y + (low ? 0.6 : 0.47) * em,
      room = em * (low || frame?.endsWith('RHOMBUS') ? 0.5 : frame ? 0.8 : 1);
    for (const letter of letters) {
      const { width } = ctx.measureText(letter);
      ctx.save();
      ctx.translate(x + em / 2, frame ? middle + 0.36 * size : y + 0.85 * em);
      if (width > room) ctx.scale(room / width, 1);
      ctx.fillText(letter, 0, 0);
      ctx.restore();
    }
    return true;
  } finally {
    ctx.restore();
  }
}
