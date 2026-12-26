import { paragraphLineAdvance } from './paragraph-geometry.mjs';
import { signedInt32 } from './signed-int32.mjs';
import { textMeasurement } from './text-measurement.mjs';

/**
 * The empty line of a paragraph that holds nothing but a floating table stands beside the table and
 * takes no room. A table that keeps to the body and still may overlap other objects sends it below:
 * the 2 saved tables of this kind and the 4 pictures do so, and none of the 318 other tables.
 */
export function ownLineBelowTable(paragraph, table, measure) {
  const source = table?.sourceGeometry;
  if (
    paragraph?.text !== '\ufffc' ||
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
      paragraph?.text === '\ufffc' && !ownLineBelowTable(paragraph, table, measure)
        ? emptyOwnLine(paragraph, measure)
        : null,
  };
}

function emptyOwnLine(paragraph, measure) {
  const { height } = textMeasurement(measure('', paragraph, 0, 'text')),
    advance = paragraphLineAdvance(paragraph.paragraphShape, height, height);
  return {
    kind: 'gap',
    text: '',
    section: paragraph.section,
    paragraph: paragraph.paragraph,
    height: advance,
    pageFitHeight: Math.min(height, advance),
    ownLine: true,
  };
}
