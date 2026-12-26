import { usesDocumentFontMetrics } from './font-layout-policy.mjs';
import { tableHostProfile } from './table-host-profile.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { inlineObjectLineAdvance } from './inline-object-line-advance.mjs';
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
