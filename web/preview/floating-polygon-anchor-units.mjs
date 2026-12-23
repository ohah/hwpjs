// A decorative layered polygon owns no inline width; never exempt unknown controls.
export function floatingPolygonAnchorUnits(content, paragraph) {
  const units = new Set();
  for (const polygon of content.polygons ?? []) {
    if (polygon.section !== paragraph.section || polygon.hostParagraph !== paragraph.paragraph)
      continue;
    if (
      polygon.source?.group_context !== null ||
      polygon.source.geometry?.treat_as_character !== false ||
      ![2, 3].includes(polygon.source.text_wrap) ||
      polygon.source.affect_line_spacing !== false ||
      !Number.isSafeInteger(polygon.anchorUnit) ||
      paragraph.text[polygon.anchorUnit] !== '\ufffc' ||
      units.has(polygon.anchorUnit)
    )
      throw new Error('UnsupportedInlineGroupPolygonAnchor');
    units.add(polygon.anchorUnit);
  }
  return [...units];
}

/** Anchors of polygons in front of or behind the text that share a document with tables. */
export function layeredPolygonAnchors(content) {
  if (!content.polygons?.length || !content.tables?.length || content.containers?.length) return [];
  const known = new Set(
    (content.floatingDrawingAnchors ?? []).map(
      (item) => `${item.section}:${item.paragraph}:${item.anchorUnit}`,
    ),
  );
  return content.polygons
    .filter(
      (polygon) =>
        polygon.source?.group_context === null &&
        polygon.source.geometry?.treat_as_character === false &&
        [2, 3].includes(polygon.source.flow?.text_wrap ?? polygon.source.text_wrap) &&
        !known.has(`${polygon.section}:${polygon.hostParagraph}:${polygon.anchorUnit}`),
    )
    .map((polygon) => ({
      section: polygon.section,
      paragraph: polygon.hostParagraph,
      anchorUnit: polygon.anchorUnit,
      node: polygon.drawingNode,
    }));
}
