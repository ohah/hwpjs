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
