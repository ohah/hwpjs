// The border and the background of a page, behind everything else on it.
import { PAGE_BORDER_SIDES } from '../../js/page-border.mjs';
import { drawingFillStyle } from './drawing-fill-paint.mjs';
import { bindHwpxPageControls, hwpxPageControlOwners } from './hwpx-page-controls.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { LEGACY_WATERMARK_TONE } from './legacy-watermark-tone.mjs';
import { lineStrokeParts } from './line-strokes.mjs';
import { paintTableImageFill } from './table-image-fill.mjs';
import { tableImageLook } from './table-image-tone.mjs';

/** The definitions of these sections. One that cannot be read leaves its pages plain. */
export function readPageBorders(editor, sections) {
  const rows = [];
  for (const section of sections) {
    try {
      const row = editor.pageBorder?.(section);
      if (row) rows.push(row);
    } catch {
      /* The text stays readable without the border. */
    }
  }
  return rows;
}

const css = (color) => `#${color.toString(16).padStart(6, '0')}`;
const drawn = (line) => line && line.style !== 'NONE';

// The looks of a picture that were measured. The canvas comes close to the others.
const TONES = new Map([
  ['0:0:false', null],
  ['0:0:true', 'grayscale601'],
  ['70:-50:true', LEGACY_WATERMARK_TONE],
]);

function toneOf({ brightness, contrast, gray }) {
  const known = TONES.get(`${brightness}:${contrast}:${gray}`);
  if (known !== undefined) return known;
  if ([brightness, contrast].some((value) => !(Math.abs(value) <= 100))) return undefined;
  return !gray && contrast === 0
    ? `brightness${brightness}`
    : tableImageLook({ brightness, contrast, gray });
}

function imageFill({ mode, color, ...look }) {
  const bitmapTone = toneOf(look);
  if (bitmapTone === undefined) return null;
  const around = color === null ? {} : { color: css(color) };
  return { state: 'image', mode, resourceId: 'page', bitmapTone, ...around };
}

function fillOf({ background, image }) {
  if (image) return imageFill(image);
  if (background?.solid) return { state: 'solid', color: css(background.solid.color) };
  if (background?.hatch) {
    const { face, hatch, style } = background.hatch;
    return { state: 'pattern', background: css(face), color: css(hatch), kind: style };
  }
  if (!background?.linear) return null;
  const { colors, angle } = background.linear;
  const stops = colors.map((color, offset) => ({ offset, color: css(color) }));
  return { state: 'linear_gradient', angle, stops };
}

/** Whether some page may show a border or a background. */
export const hasPageBorder = (content) =>
  (content.pageBorders ?? []).some(
    (border) => fillOf(border) || Object.values(border.lines).some(drawn),
  );

/** Pages of an HWPX file on which a control hides the border or the background. */
function hiddenParts(content, layout) {
  const hides = (control) => control.kind === 'hide' && (control.hideBorder || control.hideFill);
  const sections = content.hwpxPageNumberSource?.sections;
  if (!sections?.some((section) => section.controls.some(hides))) return new Map();
  const parts = new Map();
  for (const key of ['hideBorder', 'hideFill']) {
    const bound = bindHwpxPageControls(
      sections,
      hwpxPageControlOwners(content),
      layout,
      (control) => control.kind === 'hide' && control[key] === true,
    );
    for (const ordinal of bound?.keys() ?? [])
      parts.set(ordinal, { ...parts.get(ordinal), [key]: true });
  }
  return parts;
}

/**
 * The boxes to paint on each page. The border around the text area leaves out the header and the
 * footer unless the definition takes them in. The preview pictures of two files show both measures.
 */
export function pageBorderPlan(content, layout) {
  if (layout?.state !== 'paginated' || !content.pageBorders?.length) return [];
  const settings = content.format === 'hwp5' ? content.pageSources : content.pageSettings;
  const hidden = hiddenParts(content, layout);
  const seen = new Set();
  const plan = [];
  for (const [ordinal, page] of layout.pages.entries()) {
    const section = page.section ?? (content.pageBorders.length === 1 ? undefined : null);
    const border = content.pageBorders.find(
      (row) => section === undefined || row.section === section,
    );
    if (!border || !page.paper || !page.page) continue;
    const first = !seen.has(border.section);
    seen.add(border.section);
    const shows = (pages) => pages === 'all' || (pages === 'first_only') === first;
    const { offsets, basis } = border;
    const [left, right, top, bottom] = PAGE_BORDER_SIDES.map((side) =>
      hwpUnitPixels(offsets[side]),
    );
    const margin = settings?.find(
      (row) => (row.section_ordinal ?? row.section) === border.section,
    )?.margin;
    const { paper, page: text } = page;
    const above = basis === 'page' && border.header ? hwpUnitPixels(margin?.header ?? 0) : 0;
    const below = basis === 'page' && border.footer ? hwpUnitPixels(margin?.footer ?? 0) : 0;
    const box =
      basis === 'page'
        ? {
            x: text.x - left,
            y: text.y - above - top,
            width: text.width + left + right,
            height: text.height + above + below + top + bottom,
          }
        : {
            x: paper.x + left,
            y: paper.y + top,
            width: paper.width - left - right,
            height: paper.height - top - bottom,
          };
    const hides = hidden.get(ordinal);
    const showsBorder = shows(border.borderPages) && !page.hideBorder && !hides?.hideBorder;
    const showsFill = shows(border.fillPages) && !page.hideBackground && !hides?.hideFill;
    const fill = showsFill ? fillOf(border) : null;
    const lines = showsBorder
      ? PAGE_BORDER_SIDES.filter((side) => drawn(border.lines[side])).map((side) => ({
          side,
          ...border.lines[side],
        }))
      : [];
    if (!fill && !lines.length) continue;
    plan.push({
      section: border.section,
      paper,
      box,
      lines,
      fill: fill && { ...fill, box: { paper, page: text, border: box }[border.fillArea] },
    });
  }
  return plan;
}

/** The sections with a page in view that has a picture behind it. */
export const pageBackgroundSections = (plan, scrollTop, height) => [
  ...new Set(
    plan
      .filter(({ paper, fill }) => fill?.state === 'image' && inView(paper, scrollTop, height))
      .map(({ section }) => section),
  ),
];

/** How the picture behind the pages of a section is decoded. */
export const pageBackgroundTone = (plan, section) =>
  plan.find((page) => page.section === section && page.fill?.state === 'image')?.fill.bitmapTone ??
  null;

const inView = (paper, scrollTop, height) =>
  paper.y + paper.height >= scrollTop && paper.y <= scrollTop + height;

function paintFill(ctx, fill, scrollTop, bitmap) {
  const area = { ...fill.box, y: fill.box.y - scrollTop };
  if (fill.state === 'image') {
    if (fill.color) {
      ctx.fillStyle = fill.color;
      ctx.fillRect(area.x, area.y, area.width, area.height);
    }
    paintTableImageFill(ctx, bitmap, fill.box, fill, scrollTop);
    return;
  }
  const style = drawingFillStyle(ctx, fill, area);
  if (!style) return;
  ctx.fillStyle = style;
  if (fill.state !== 'pattern') {
    ctx.fillRect(area.x, area.y, area.width, area.height);
    return;
  }
  // The pattern begins at its area, so it moves with the page.
  ctx.save();
  ctx.translate(area.x, area.y);
  ctx.fillRect(0, 0, area.width, area.height);
  ctx.restore();
}

/** `bitmapOf` gives the picture of a section once it is there. */
export function paintPageBorders(ctx, plan, scrollTop, height, bitmapOf = () => null) {
  for (const { section, paper, box, lines, fill } of plan) {
    if (!inView(paper, scrollTop, height)) continue;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(paper.x, paper.y - scrollTop, paper.width, paper.height);
      ctx.clip();
      if (fill) paintFill(ctx, fill, scrollTop, bitmapOf(section));
      for (const line of lines) paintLine(ctx, line, { ...box, y: box.y - scrollTop });
    } finally {
      ctx.restore();
    }
  }
}

function paintLine(ctx, { side, style, width, color }, { x, y, width: across, height: down }) {
  const pixels = Math.max((width / 100 / 25.4) * 96, 0.5);
  ctx.strokeStyle = css(color);
  for (const part of lineStrokeParts(style, pixels) ?? []) {
    ctx.lineWidth = part.width;
    ctx.lineCap = part.round ? 'round' : 'butt';
    ctx.setLineDash(part.dash);
    // The outer stroke of a compound line stays outside on every side.
    const inwards = side === 'left' || side === 'top' ? part.offset : -part.offset;
    const reach = part.dash.length ? 0 : pixels / 2;
    ctx.beginPath();
    if (side === 'left' || side === 'right') {
      const at = (side === 'left' ? x : x + across) + inwards;
      ctx.moveTo(at, y - reach);
      ctx.lineTo(at, y + down + reach);
    } else {
      const at = (side === 'top' ? y : y + down) + inwards;
      ctx.moveTo(x - reach, at);
      ctx.lineTo(x + across + reach, at);
    }
    ctx.stroke();
  }
}
