// The border and the background of a page, behind everything else on it.
import { PAGE_BORDER_SIDES } from '../../js/page-border.mjs';
import { drawingFillStyle } from './drawing-fill-paint.mjs';
import { bindHwpxPageControls, hwpxPageControlOwners } from './hwpx-page-controls.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { lineStrokeParts } from './line-strokes.mjs';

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

function fillOf(background) {
  if (background?.solid) return { state: 'solid', color: css(background.solid.color) };
  if (!background?.linear) return null;
  const { colors, angle } = background.linear;
  const stops = colors.map((color, offset) => ({ offset, color: css(color) }));
  return { state: 'linear_gradient', angle, stops };
}

/** Whether some page may show a border or a background. */
export const hasPageBorder = (content) =>
  (content.pageBorders ?? []).some(
    ({ background, lines }) => fillOf(background) || Object.values(lines).some(drawn),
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
    const fill = showsFill ? fillOf(border.background) : null;
    const lines = showsBorder
      ? PAGE_BORDER_SIDES.filter((side) => drawn(border.lines[side])).map((side) => ({
          side,
          ...border.lines[side],
        }))
      : [];
    if (!fill && !lines.length) continue;
    plan.push({
      paper,
      box,
      lines,
      fill: fill && { ...fill, box: { paper, page: text, border: box }[border.fillArea] },
    });
  }
  return plan;
}

export function paintPageBorders(ctx, plan, scrollTop, height) {
  for (const { paper, box, lines, fill } of plan) {
    if (paper.y + paper.height < scrollTop || paper.y > scrollTop + height) continue;
    ctx.save();
    try {
      ctx.beginPath();
      ctx.rect(paper.x, paper.y - scrollTop, paper.width, paper.height);
      ctx.clip();
      if (fill) {
        const area = { ...fill.box, y: fill.box.y - scrollTop };
        const style = drawingFillStyle(ctx, fill, area);
        if (style) {
          ctx.fillStyle = style;
          ctx.fillRect(area.x, area.y, area.width, area.height);
        }
      }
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
