// The lines between the columns of the body text. Cells and boxes have their own
// (owned-column-separators.mjs).
import { BORDER_WIDTHS_HUNDREDTH_MM, HWP5_BORDER_LINES } from '../../js/border-fill-values.mjs';
import { columnReferenceBoxes } from './column-reference-boxes.mjs';
import { hwp5ColumnContext } from './hwp5-column-flow.mjs';
import { lineStrokeParts } from './line-strokes.mjs';
import { rowTextHeight, rowTextTop } from './row-geometry.mjs';

// Both formats store the color with red in the lowest byte.
const css = (color) =>
  `#${[0, 8, 16].map((shift) => ((color >>> shift) & 255).toString(16).padStart(2, '0')).join('')}`;

function hwp5Definitions(content) {
  // Cells and boxes can set columns of their own, which leave those of the page alone.
  const body =
    content.currentParagraphFlows &&
    new Set(
      content.currentParagraphFlows
        .filter((flow) => flow.top_level === true)
        .map((flow) => `${flow.section}:${flow.paragraph}`),
    );
  const ofBody = (source) => !body || body.has(`${source.section}:${source.current_paragraph}`);
  return (content.columnDisplaySources ?? []).filter(ofBody).map((source) => ({
    section: source.section,
    paragraph: source.current_paragraph,
    unit: source.display_unit ?? 0,
    declaration: hwp5ColumnContext(source),
    line: source.line_type
      ? {
          style: HWP5_BORDER_LINES[source.line_type],
          width: BORDER_WIDTHS_HUNDREDTH_MM[source.line_width],
          color: source.color,
        }
      : null,
  }));
}
function hwpxDefinitions(content) {
  return (content.paragraphFlows ?? [])
    .filter((flow) => flow.top_level === true)
    .flatMap((flow) =>
      (flow.column_changes ?? []).map(({ unit, declaration }) => ({
        section: flow.section,
        paragraph: flow.paragraph,
        unit,
        declaration,
        line: declaration?.line ?? null,
      })),
    );
}
const before = (definition, row) =>
  definition.section === row.section &&
  (definition.paragraph < row.paragraph ||
    (definition.paragraph === row.paragraph && definition.unit <= (row.startUnit ?? 0)));

/**
 * Hangul draws a line behind each column that holds text. It goes to the end of the page when the
 * text runs over to the next page, and only as far as the text when the columns end or when a break
 * sends what follows to the next page.
 */
export function bodyColumnRules(content, layout) {
  if (layout?.state !== 'paginated') return [];
  let definitions;
  try {
    definitions = content.format === 'hwp5' ? hwp5Definitions(content) : hwpxDefinitions(content);
  } catch {
    return [];
  }
  if (!definitions.some(({ line, declaration }) => line && declaration?.count > 1)) return [];
  const broken = new Set(
    (content.paragraphFlows ?? [])
      .filter((flow) => flow.page_break === true || flow.column_break === true)
      .map((flow) => `${flow.section}:${flow.paragraph}`),
  );
  // The part of each page that the text of one definition takes.
  const spans = new Map();
  for (const row of layout.rows ?? []) {
    if (!Number.isInteger(row.pageOrdinal) || !Number.isFinite(row.y)) continue;
    if (!Number.isInteger(row.columnOrdinal) || row.pageArea || row.memoPane) continue;
    const definition = definitions.findLast((item) => before(item, row));
    if (!definition?.line || definition.declaration.count < 2) continue;
    if (!spans.has(definition)) spans.set(definition, new Map());
    const pages = spans.get(definition);
    const text = row.kind === 'text';
    const bottom = row.y + (text ? rowTextTop(row) + rowTextHeight(row) : row.height);
    if (!pages.has(row.pageOrdinal))
      pages.set(row.pageOrdinal, {
        top: Infinity,
        bottom: -Infinity,
        filled: new Set(),
        // Whether a break brought the first line here.
        broken: !row.startUnit && broken.has(`${row.section}:${row.paragraph}`),
      });
    const span = pages.get(row.pageOrdinal);
    span.top = Math.min(span.top, row.y);
    span.bottom = Math.max(span.bottom, bottom);
    if (!text || row.endUnit > row.startUnit) span.filled.add(row.columnOrdinal);
  }
  const rules = [];
  for (const [{ declaration, line }, pages] of spans) {
    const ordinals = [...pages.keys()].sort((a, b) => a - b);
    const width = (line.width / 100 / 25.4) * 96;
    const parts = lineStrokeParts(line.style, width);
    if (!parts) continue;
    for (const ordinal of ordinals) {
      const page = layout.pages[ordinal]?.page;
      const columns = page && columnReferenceBoxes(page, declaration);
      if (columns?.state !== 'placed') continue;
      const span = pages.get(ordinal);
      const top = ordinal === ordinals[0] ? span.top : page.y;
      const next = pages.get(ordinals[ordinals.indexOf(ordinal) + 1]);
      const bottom = !next || next.broken ? span.bottom : page.y + page.height;
      for (const [index, box] of columns.boxes.entries()) {
        const beside = columns.boxes[index + 1];
        if (!beside || !span.filled.has(index)) continue;
        const [left, right] = box.x < beside.x ? [box, beside] : [beside, box];
        const x = (left.x + left.width + right.x) / 2;
        rules.push({ x, top, bottom, parts, color: css(line.color) });
      }
    }
  }
  return rules;
}

export function paintBodyColumnRules(ctx, rules, scrollTop, height) {
  for (const { x, top, bottom, parts, color } of rules) {
    if (bottom < scrollTop || top > scrollTop + height) continue;
    ctx.save();
    ctx.strokeStyle = color;
    for (const part of parts) {
      ctx.lineWidth = part.width;
      ctx.setLineDash(part.dash);
      ctx.beginPath();
      ctx.moveTo(x + part.offset, top - scrollTop);
      ctx.lineTo(x + part.offset, bottom - scrollTop);
      ctx.stroke();
    }
    ctx.restore();
  }
}
