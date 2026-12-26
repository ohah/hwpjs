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

/** The paragraphs with the anchors of groups in front of or behind the text, which take no room. */
export function markGroupAnchors(paragraphs, containers) {
  const units = new Map();
  for (const { section, hostParagraph, anchorUnit, source } of containers ?? [])
    if (
      source?.group_context === null &&
      source.geometry?.treat_as_character === false &&
      [2, 3].includes(source.flow?.text_wrap ?? source.text_wrap) &&
      Number.isSafeInteger(anchorUnit)
    ) {
      const key = `${section}:${hostParagraph}`;
      units.set(key, [...(units.get(key) ?? []), anchorUnit]);
    }
  if (!units.size) return paragraphs;
  return paragraphs.map((paragraph) => {
    const own = units
      .get(`${paragraph.section}:${paragraph.paragraph}`)
      ?.filter((unit) => paragraph.text?.[unit] === '\ufffc');
    return own?.length
      ? {
          ...paragraph,
          floatingPolygonUnits: [...new Set([...(paragraph.floatingPolygonUnits ?? []), ...own])],
        }
      : paragraph;
  });
}
