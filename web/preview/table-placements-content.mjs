export function attachTablePlacements(editor, sections, content, paragraphOffset = 0) {
  content.tablePlacementsErrors = [];
  for (const paragraph of content.paragraphs ?? []) {
    delete paragraph.afterControlUnit;
    delete paragraph.leadingTableControlStyle;
  }
  for (const section of sections) {
    let placements;
    try {
      placements = editor.tablePlacements(section.index);
    } catch (error) {
      content.tablePlacementsErrors.push({ section: section.index, error: error.message });
      continue;
    }
    const tables = new Map(
      content.tables.filter((t) => t.section === section.index).map((t) => [t.tableNode, t]),
    );
    for (const placement of placements) {
      const table = tables.get(placement.tableNode);
      if (!table) continue;
      table.hostParagraph = placement.paragraph + paragraphOffset;
      if (Object.hasOwn(placement, 'anchorUnit')) table.anchorUnit = placement.anchorUnit;
      const host = placement.afterControl
        ? content.paragraphs?.find(
            (row) => row.section === section.index && row.paragraph === table.hostParagraph,
          )
        : undefined;
      if (host && host.afterControlUnit == null) {
        host.afterControlUnit = placement.anchorUnit;
        if (placement.leadingCharShapeId != null)
          host.leadingTableControlStyle = placement.leadingCharShapeId;
      }
      table.parentTableNode = placement.parentTableNode;
      table.parentListNode = placement.parentListNode;
    }
  }
  return content;
}
