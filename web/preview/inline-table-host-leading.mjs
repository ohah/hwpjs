import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { tableHostProfile } from './table-host-profile.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { inlineObjectLineAdvance } from './inline-object-line-advance.mjs';
import { pageRowFitHeight } from './page-row-extents.mjs';
import { paragraphLineAdvance, paragraphSpacePixels } from './paragraph-geometry.mjs';

// 하단 표를 기준 문단과 같이 옮길 때는 빈 기준 줄의 줄 간격까지 필요하다.
// 이 높이는 쪽을 고를 때만 쓰며 표 자체의 위치나 크기에는 더하지 않는다.
export function heldTableAnchorAdvance(table, host, measure) {
  const source = table?.sourceGeometry;
  if (
    source?.hold_anchor !== true ||
    source.vertical_relative !== 1 ||
    source.vertical_alignment !== 2 ||
    source.text_wrap !== 1 ||
    source.flow_with_text !== true ||
    source.allow_overlap !== false ||
    source.geometry?.treat_as_character !== false ||
    typeof measure !== 'function'
  )
    return 0;
  const profile = tableHostProfile(host, table);
  if (!profile?.tableOnly) return 0;
  const shape = host.paragraphShape;
  const { height, spacingBasisHeight } = textMeasurement(measure('', host, profile.unit, 'text'));
  return (
    paragraphSpacePixels(shape?.before) +
    paragraphLineAdvance(shape, height, height, { spacingBasisHeight })
  );
}

// A paragraph that holds only a table still has the space of its text below the line. Below 100% that
// space is negative, and the next line reaches into the table's outer margin.
export function inlineTableHostLeading(table, host, inkHeight, measure) {
  if (
    !usesDocumentFontMetrics(host?.paragraphShape?.spacingFormat) ||
    table?.sourceGeometry?.geometry?.treat_as_character !== true
  )
    return 0;
  const profile = tableHostProfile(host, table);
  if (!profile?.tableOnly) return 0;
  // "Affects line spacing" takes the space from the whole line, table included.
  if (table.sourceGeometry.affect_line_spacing === true)
    return (
      inlineObjectLineAdvance(host.paragraphShape, inkHeight, inkHeight, inkHeight) - inkHeight
    );
  const glyphHeight = Math.max(
    textMeasurement(measure('', host, profile.unit, 'text')).height,
    textMeasurement(measure('', host, host.text.length, 'text')).height,
  );
  return (
    inlineObjectLineAdvance(host.paragraphShape, inkHeight, glyphHeight, inkHeight) - inkHeight
  );
}

/** Adds that space to the last band of the table. Null when there is something wrong with it. */
export function bandsWithHostLeading(bands, entry) {
  const leading = entry.inlineFlow ? 0 : (entry.inlineHostLeading ?? 0);
  if (!Number.isFinite(leading) || (leading !== 0 && entry.inline !== true)) return null;
  if (entry.emptyFootFrame && bands.rows.length === 1 && bands.rows[0].tableVerticalSource)
    bands.rows[0].emptyFootFrame = true;
  if (entry.heldAnchorAdvance && bands.rows[0]?.tableVerticalSource)
    bands.rows[0].heldAnchorAdvance = entry.heldAnchorAdvance;
  if (leading === 0) return bands;
  const last = bands.rows.at(-1),
    fit = pageRowFitHeight(last);
  if (fit === null || fit <= 0 || !(last.height + leading > 0)) return null;
  last.height += leading;
  last.pageFitHeight = Math.min(fit, last.height);
  return bands;
}
