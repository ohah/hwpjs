import { fillPageText } from './page-text-layer.mjs';
// System-font preview policy, not the source application's ruby shaping.
export function dutmalAt(paragraph, unit) {
  if (paragraph?.text?.[unit] !== '\ufffc') return null;
  const rows = paragraph.dutmal?.filter((row) => row.unit === unit) ?? [];
  return rows.length === 1 ? rows[0] : null;
}

/** Heights of a word and its small letters. Null when they cannot be painted. */
export function dutmalLine(row, height) {
  const raw = row?.sourceAttributes?.sz_ratio;
  if (typeof raw !== 'string' || !/^\d{1,3}$/.test(raw)) return null;
  const ratio = Number(raw) === 0 ? 0.5 : Number(raw) / 100;
  if (ratio <= 0 || ratio > 2 || !Number.isFinite(height) || height <= 0) return null;
  const sub = row.subText ? height * ratio : 0,
    gap = sub ? 2 : 0;
  return {
    ratio,
    sub,
    gap,
    main: height,
    height: height + sub + gap,
    above: row.sourceAttributes.pos_type === 'TOP' ? sub + gap : 0,
  };
}

export function dutmalPaintPlan(row, font, height, measure) {
  const attributes = row?.sourceAttributes;
  if (
    !row ||
    typeof row.mainText !== 'string' ||
    typeof row.subText !== 'string' ||
    !['TOP', 'BOTTOM'].includes(attributes?.pos_type) ||
    !['LEFT', 'CENTER', 'RIGHT', 'JUSTIFY', 'DISTRIBUTE', 'DISTRIBUTE_SPACE'].includes(
      attributes?.alignment,
    )
  )
    return null;
  const line = dutmalLine(row, height);
  if (!line) return null;
  const { ratio, gap } = line;
  const match = /(?:^|\s)(\d+(?:\.\d+)?)(px|pt)(?=\s)/.exec(font);
  if (!match) return null;
  const subFont = font.replace(match[1] + match[2], String(Number(match[1]) * ratio) + match[2]);
  const mainWidth = measure(row.mainText, font),
    subWidth = measure(row.subText, subFont);
  if (![mainWidth, subWidth].every((width) => Number.isFinite(width) && width >= 0)) return null;
  const width = Math.max(mainWidth, subWidth);
  const offset = (advance) =>
    attributes.alignment === 'LEFT'
      ? 0
      : attributes.alignment === 'RIGHT'
        ? width - advance
        : (width - advance) / 2;
  return {
    width,
    height: line.height,
    previewDefaultRatio: Number(attributes.sz_ratio) === 0,
    main: {
      text: row.mainText,
      font,
      x: offset(mainWidth),
      y: line.above,
    },
    sub: {
      text: row.subText,
      font: subFont,
      x: offset(subWidth),
      y: attributes.pos_type === 'TOP' ? 0 : height + gap,
    },
  };
}

export function paintDutmal(ctx, plan, x, y) {
  if (!plan) return false;
  ctx.save();
  try {
    for (const run of [plan.main, plan.sub]) {
      ctx.font = run.font;
      fillPageText(ctx, run.text, x + run.x, y + run.y);
    }
  } finally {
    ctx.restore();
  }
  return true;
}
