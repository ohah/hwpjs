import { paragraphLineAdvance } from './paragraph-geometry.mjs';
import { holdsOnlyTables } from './tables-only-paragraph.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { textMeasurement } from './text-measurement.mjs';
import { tableAnchorHold } from './held-page-table.mjs';

// A floating table can move independently only when its paragraph fits
// and the source does not keep the anchor with the table.
export function repeatedHeadingAnchor(paragraph, table, measure) {
  const source = table?.sourceGeometry;
  if (
    table?.pagination?.page_break !== 'cell' ||
    table.pagination.repeat_header !== true ||
    table.sourceCaption ||
    source?.geometry?.treat_as_character !== false ||
    source.geometry.vertical_offset !== 0 ||
    source.flow_with_text !== true ||
    typeof source.allow_overlap !== 'boolean' ||
    source.text_wrap !== 1 ||
    source.vertical_relative !== 2 ||
    source.vertical_alignment !== 0 ||
    tableAnchorHold(table) !== false ||
    !holdsOnlyTables(paragraph, 1)
  )
    return null;
  return emptyOwnLine(paragraph, measure);
}

/**
 * The empty line of a paragraph that holds nothing but a floating table stands beside the table and
 * takes no room. A table that keeps to the body and still may overlap other objects sends it below:
 * the 2 saved tables of this kind and the 4 pictures do so, and none of the 318 other tables.
 */
export function ownLineBelowTable(paragraph, table, measure) {
  const source = table?.sourceGeometry;
  if (
    !holdsOnlyTables(paragraph, 1) ||
    source?.geometry?.treat_as_character !== false ||
    source.flow_with_text !== true ||
    source.allow_overlap !== true ||
    source.vertical_relative !== 2 ||
    signedInt32(source.geometry.vertical_offset) !== 0
  )
    return null;
  return emptyOwnLine(paragraph, measure);
}

/**
 * What a table does that no longer fits on the page. One that keeps to the body and is not cut
 * goes to the top of the next page alone, and the text goes on where the table would have been:
 * 3 saved tables of 3 do so. Its own empty line comes first when it is not below the table anyway.
 */
export function tableDeferral(paragraph, table, measure) {
  const source = table?.sourceGeometry;
  if (
    source?.geometry?.treat_as_character !== false ||
    source.flow_with_text !== true ||
    source.text_wrap !== 1 ||
    source.vertical_relative !== 2 ||
    source.vertical_alignment !== 0 ||
    table.pagination?.page_break !== 'none'
  )
    return null;
  return {
    line:
      holdsOnlyTables(paragraph, 1) && !ownLineBelowTable(paragraph, table, measure)
        ? emptyOwnLine(paragraph, measure)
        : null,
  };
}

function emptyOwnLine(paragraph, measure, taken = 0) {
  const { height } = textMeasurement(measure('', paragraph, 0, 'text')),
    advance = paragraphLineAdvance(paragraph.paragraphShape, height, height) - taken;
  if (!(advance > 0)) return null;
  return {
    kind: 'gap',
    text: '',
    section: paragraph.section,
    paragraph: paragraph.paragraph,
    height: advance,
    // Only the space below the letters may be left, which needs no room on the page.
    pageFitHeight: Math.min(Math.max(height - taken, 1 / 75), advance),
    ownLine: true,
  };
}

/**
 * What the empty line still takes below the tables of its paragraph. A table lower than the line
 * leaves the rest of it. Several tables in one paragraph stand one below the other, and the line
 * comes after the last: 3 of 3 saved ones on a single page do so.
 */
function hasBlockTablesOnly(entries) {
  return !entries.some(({ table }) => {
    const source = table.sourceGeometry;
    return (
      source?.geometry?.treat_as_character !== false ||
      source.text_wrap !== 1 ||
      source.vertical_relative !== 2
    );
  });
}

// Called only after the host has accounted for every structural and table unit.
export function lineBelowStackedTables(paragraph, entries, measure) {
  return entries.length > 1 && hasBlockTablesOnly(entries)
    ? emptyOwnLine(paragraph, measure)
    : null;
}

export function ownLineBelowTables(paragraph, entries, measure) {
  if (!holdsOnlyTables(paragraph, entries.length)) return null;
  if (entries.length !== 1) return lineBelowStackedTables(paragraph, entries, measure);
  if (!hasBlockTablesOnly(entries)) return null;
  const [{ table, height }] = entries;
  return (
    ownLineBelowTable(paragraph, table, measure) ??
    // A table that is not cut may leave its place to the text, see `tableDeferral`.
    (table.pagination?.page_break !== 'none' &&
    signedInt32(table.sourceGeometry.geometry.vertical_offset) === 0
      ? emptyOwnLine(paragraph, measure, height)
      : null)
  );
}
