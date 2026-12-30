import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { structuralAnchorUnits } from './structural-anchor-units.mjs';
import { hwp5LineSpacing } from './hwp5-line-spacing.mjs';
import { LINE_ASCENT } from './row-baseline.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';
import { paragraphSpacing, lineRoom } from './paragraph-geometry.mjs';

// A HWP-to-HWPX conversion may repeat the style's percentage in every saved line.
// Such a line must neither replace current metrics nor invalidate unrelated paragraphs.
export function hasStoredAdvance(line, shape) {
  if (!line || !usesDocumentFontMetrics(shape?.spacingFormat)) return false;
  const { kind, value } = paragraphSpacing(shape);
  return kind === 0 && hwp5LineSpacing(kind, value, line.height)?.extra !== line.spacing;
}

// HWP5 keeps the section and column marks in the first line's display units.
// The text after that prefix must still be a single, ordinary body line.
function plainBodyText(paragraph, format, index, flow, columns) {
  const text = paragraph.text;
  if (!text.length || /[\n\r\t]/u.test(text)) return false;
  if (!text.includes('\ufffc')) return true;
  if (format !== 'hwp5') return false;
  const anchors = paragraph.structuralAnchors;
  // A later column declaration need not change the column count. Require the
  // native owner, current unit and display anchor to describe the same mark.
  if (index > 0) {
    const anchor = anchors?.[0];
    const source = columns?.get(flow.source_node);
    if (
      !source ||
      source.count !== 1 ||
      source.section !== flow.section ||
      source.current_paragraph !== flow.paragraph ||
      source.current_unit !== 0 ||
      source.display_unit !== 0 ||
      source.display_end !== 1 ||
      flow.column_changes?.length !== 1 ||
      flow.column_changes[0].unit !== 0 ||
      anchors?.length !== 1 ||
      anchor?.kind !== 'column' ||
      anchor.unit !== 0 ||
      anchor.current_unit !== 0 ||
      anchor.control_node !== source.source_node ||
      text.length <= 1 ||
      text.includes('\ufffc', 1)
    )
      return false;
  } else if (
    anchors?.length !== 2 ||
    anchors[0]?.kind !== 'section' ||
    anchors[1]?.kind !== 'column' ||
    anchors[0].unit !== 0 ||
    anchors[1].unit !== 1 ||
    text.length <= 2 ||
    text.includes('\ufffc', 2)
  )
    return false;
  try {
    return structuralAnchorUnits(paragraph).size === (index === 0 ? 2 : 1);
  } catch {
    return false;
  }
}

// A plain line can have an original advance different from that of its style.
// The body is measured first. If a line wraps or its owner/width no longer matches,
// keep the entire measured flow. Never reuse a saved page coordinate.
export function storedBodyAdvances(content, rows, flows, page) {
  if (
    !usesDocumentFontMetrics(content.format) ||
    content.limited ||
    content.window ||
    !flows.some((flow) => flow.stored_single_line) ||
    rows.length !== flows.length ||
    rows.length !== content.paragraphs.length
  )
    return rows;
  const columns =
    content.format === 'hwp5' && content.columnDisplaySources?.length > 1
      ? new Map(content.columnDisplaySources.map((source) => [source.paragraph_node, source]))
      : undefined;
  const result = [];
  let y = 0;
  for (const [i, row] of rows.entries()) {
    const paragraph = content.paragraphs[i];
    const flow = flows[i];
    const line = flow.stored_single_line;
    const spacing = paragraphSpacing(row.paragraphShape);
    if (
      flow.host !== 'body' ||
      !flow.top_level ||
      flow.section !== row.section ||
      flow.paragraph !== row.paragraph ||
      paragraph.section !== row.section ||
      paragraph.paragraph !== row.paragraph ||
      paragraph.clipped ||
      row.kind !== 'text' ||
      !row.lastLine ||
      row.startUnit !== 0 ||
      row.endUnit !== paragraph.text.length ||
      row.text !== paragraph.text ||
      !plainBodyText(paragraph, content.format, i, flow, columns) ||
      row.numberPrefix ||
      row.textTop !== 0 ||
      row.paragraphShape?.spacingFormat !== content.format ||
      spacing.kind !== 0
    )
      return rows;
    if (
      line &&
      (![line.width, line.height, line.spacing].every(Number.isSafeInteger) ||
        (line.width !== Math.round(page.width * 75) &&
          line.width !== Math.round(lineRoom(page.width) * 75)) ||
        row.paragraphX !== 0 ||
        row.width !== page.width ||
        line.height < Math.round(row.textHeight * 75) ||
        line.spacing < 0)
    )
      return rows;
    if (!hasStoredAdvance(line, row.paragraphShape)) {
      result.push({ ...row, y });
      y += row.height;
      continue;
    }
    const height = hwpUnitPixels(line.height + line.spacing);
    if (height > page.height || height <= 0) return rows;
    // A taller stored line moves the glyphs down to its baseline without changing their size.
    const pageFitHeight = hwpUnitPixels(line.height);
    const textTop = Math.max(0, pageFitHeight - row.textHeight) * LINE_ASCENT;
    result.push({ ...row, y, height, textTop, pageFitHeight });
    y += height;
  }
  return result;
}
