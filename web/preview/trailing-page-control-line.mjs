import { layoutContent } from './layout.mjs';
import { tableOuterWidth } from './line-above-wide-table.mjs';
import { paragraphLineGeometry } from './paragraph-geometry.mjs';

// A hidden control can occupy a line after a wide table without adding
// another display unit or a new caret position.
export function trailingPageControlLine(
  content,
  paragraph,
  flow,
  table,
  width,
  measure,
  lastParagraph = true,
) {
  if (
    content.format !== 'hwpx' ||
    paragraph.text !== '\ufffc' ||
    table.anchorUnit !== 0 ||
    table.section !== paragraph.section ||
    table.hostParagraph !== paragraph.paragraph ||
    table.sourceGeometry?.geometry?.treat_as_character !== true ||
    flow?.top_level !== true ||
    flow.host !== 'body' ||
    flow.single_column !== true ||
    flow.paragraph !== paragraph.paragraph ||
    flow.section !== paragraph.section ||
    !Number.isSafeInteger(flow.source_node) ||
    !flow.control_shapes?.length ||
    paragraph.paragraphShape?.before ||
    paragraph.paragraphShape?.after
  )
    return null;
  const mark = flow.control_shapes.at(-1);
  if (mark.unit !== 1 || !Number.isSafeInteger(mark.char_shape_id) || mark.char_shape_id < 0)
    return null;
  const declaration = content.hwpxPageNumberSource?.sections?.find(
    (s) => s.section === paragraph.section,
  );
  const matching = declaration?.controls?.filter((c) => c.sourceNode === flow.source_node);
  const position = declaration?.position;
  if (matching?.length === 0 && position?.sourceNode === flow.source_node) {
    // The section settings precede the table, the page position follows it.
    if (
      (position.paragraph != null && position.paragraph !== paragraph.paragraph) ||
      flow.control_shapes.length !== 2 ||
      flow.control_shapes[0].unit !== 0 ||
      declaration.laterPositions?.some((other) => other.sourceNode === flow.source_node)
    )
      return null;
  } else {
    if (!lastParagraph || flow.control_shapes.length !== 1 || matching?.length !== 1) return null;
    const [control] = matching;
    if (
      (control.paragraph != null && control.paragraph !== paragraph.paragraph) ||
      control.kind !== 'hide' ||
      control.value !== true ||
      control.hideHeader ||
      control.hideFooter ||
      control.hideMasterPage ||
      control.hideBorder ||
      control.hideFill
    )
      return null;
  }
  const line = paragraphLineGeometry(paragraph.paragraphShape, width, 0, true);
  if (!(tableOuterWidth(table) > line.width + 1e-6)) return null;
  const empty = {
    section: paragraph.section,
    paragraph: paragraph.paragraph,
    text: '',
    editable: false,
    selectable: false,
    paragraphShape: paragraph.paragraphShape,
    characterRanges: [{ start: 0, end: 0, charShapeId: mark.char_shape_id }],
  };
  const { rows } = layoutContent({ paragraphs: [empty], limited: false }, width, measure, 1, {
    documentBody: true,
  });
  if (rows.length !== 1 || rows[0].kind !== 'text') return null;
  return {
    ...rows[0],
    startUnit: 1,
    endUnit: 1,
    boundaries: [{ unit: 1, x: 0 }],
    sourceObjectAnchor: true,
  };
}
