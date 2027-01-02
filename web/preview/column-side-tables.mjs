import { columnAnchorLines, columnOwner } from './column-anchor-lines.mjs';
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

const hasColumns = (content) =>
  content.paragraphFlows?.some((flow) => flow.top_level && flow.single_column === false);

// 한 단에서 떠 있는 그림은 본문 줄을 다시 나눈다. 이때 같은 구역의
// 왼쪽 표가 차지한 자리도 함께 넘겨야 표 아래로 본문이 밀리지 않는다.
function besideBodyPicture(content, table) {
  const s = table.sourceGeometry;
  if (
    table.sourceCaption ||
    s.has_caption ||
    table.anchorUnit !== 0 ||
    s.text_flow !== 0 ||
    !s.flow_with_text ||
    s.allow_overlap !== false ||
    s.vertical_relative !== 2 ||
    s.horizontal_relative !== 2 ||
    s.vertical_alignment !== 0 ||
    s.horizontal_alignment !== 0 ||
    s.geometry.width_relative !== 4 ||
    s.geometry.height_relative !== 2
  )
    return false;
  const body = (id) =>
    content.paragraphs?.find(
      (p) => p.section === table.section && p.paragraph === id && !p.tableCell && !p.drawingText,
    );
  const host = body(table.hostParagraph);
  return (
    host?.text?.startsWith('\ufffc') &&
    /[^\s\ufffc]/u.test(host.text) &&
    content.pictures?.some(
      (p) =>
        p.section === table.section &&
        p.paragraph !== table.hostParagraph &&
        p.flow?.textWrap === 0 &&
        p.geometry?.treatAsCharacter === false &&
        body(p.paragraph),
    )
  );
}

export function columnSideTables(content) {
  const side = (content.tables ?? []).filter(standsBesideText);
  return hasColumns(content) || side.every((table) => besideBodyPicture(content, table))
    ? side
    : [];
}

/**
 * Text in columns makes room for such a table as it does for a picture, and the table is drawn in
 * that room. It stays in one piece.
 */
export function layoutColumnSideTables(content, side, measure, maxRows, layoutBody) {
  const beside = new Set(side);
  const single = !hasColumns(content);
  const lines = columnAnchorLines(
    content.paragraphs,
    side.map((table) => {
      const s = table.sourceGeometry,
        g = s.geometry;
      return {
        section: table.section,
        paragraph: table.hostParagraph,
        anchorUnit: table.anchorUnit,
        caption: table.sourceCaption,
        geometry: {
          treatAsCharacter: g.treat_as_character,
          verticalOffset: g.vertical_offset,
          horizontalOffset: g.horizontal_offset,
        },
        flow: { textWrap: s.text_wrap, textFlow: s.text_flow },
        position: {
          relations: [
            s.vertical_relative,
            s.horizontal_relative,
            s.vertical_alignment,
            s.horizontal_alignment,
          ],
          flags: [s.affect_line_spacing, s.flow_with_text],
        },
      };
    }),
  );
  const atLine = (table) =>
    lines.has(columnOwner({ section: table.section, paragraph: table.hostParagraph }));
  const objects = side.map((table) => {
    const source = table.sourceGeometry;
    return {
      id: `${table.section}:${table.tableNode}`,
      section: table.section,
      node: table.tableNode,
      paragraph: table.hostParagraph,
      anchorUnit: table.anchorUnit,
      source: {
        ...(single && { leftBodyTable: true }),
        columnAnchorLine: atLine(table),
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
        ? {
            ...table,
            columnAnchorLine: atLine(table),
            // The side selection above already determined the free area.
            sourceGeometry: {
              ...table.sourceGeometry,
              text_wrap: 3,
              ...(table.sourceGeometry.text_flow === 3 && { text_flow: 0 }),
            },
          }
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
