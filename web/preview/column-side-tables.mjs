import { layoutAroundObjects } from './object-reservations.mjs';
import { layoutOverlayTableBody } from './overlay-table-body-layout.mjs';

/** A table of the text beside which the lines of its column go on. */
const standsBesideText = (table) => {
  const source = table.sourceGeometry;
  return (
    table.parentTableNode == null &&
    source?.geometry?.treat_as_character === false &&
    source.text_wrap === 0
  );
};

/** The tables beside the text of a section whose text stands in columns. */
export function columnSideTables(content) {
  if (!content.paragraphFlows?.some((flow) => flow.top_level && flow.single_column === false))
    return [];
  return (content.tables ?? []).filter(standsBesideText);
}

/**
 * Text in columns makes room for such a table as it does for a picture, and the table is drawn in
 * that room. It stays in one piece.
 */
export function layoutColumnSideTables(content, side, measure, maxRows, layoutBody) {
  const beside = new Set(side);
  const objects = side.map((table) => {
    const source = table.sourceGeometry;
    return {
      id: `${table.section}:${table.tableNode}`,
      section: table.section,
      node: table.tableNode,
      paragraph: table.hostParagraph,
      anchorUnit: table.anchorUnit,
      source: {
        geometry: source.geometry,
        position: {
          relations: [
            source.vertical_relative,
            source.horizontal_relative,
            source.vertical_alignment,
            source.horizontal_alignment,
          ],
          flags: [
            source.affect_line_spacing,
            source.flow_with_text,
            source.allow_overlap,
            source.hold_anchor,
          ],
        },
        flow: {
          text_wrap: source.text_wrap,
          text_flow: source.text_flow,
          z_order: source.z_order,
          outside_margins: source.out_margin,
        },
      },
    };
  });
  const overlaid = {
    ...content,
    tables: content.tables.map((table) =>
      beside.has(table)
        ? { ...table, sourceGeometry: { ...table.sourceGeometry, text_wrap: 3 } }
        : table,
    ),
  };
  return layoutOverlayTableBody(overlaid, measure, maxRows, (body, bodyMeasure, budget) => {
    const layout = layoutAroundObjects(body, objects, bodyMeasure, (flow) =>
      layoutBody(body, bodyMeasure, budget, flow),
    );
    if (layout.state !== 'paginated') return layout;
    const page = { ...layout };
    delete page.placeholderReservations;
    return page;
  });
}
