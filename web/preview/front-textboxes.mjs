const key = (section, node) => `${section}:${node}`;

/**
 * A transparent box still has to paint its letters above lower pictures. Keep its
 * text and fill in the same z slot. Boxes containing tables follow the page scene.
 */
export function frontTextboxes(content, layout) {
  const sources = new Map(
    (content.drawings ?? [])
      .filter(
        ({ source }) =>
          source?.flow?.text_wrap === 3 &&
          source.group_context == null &&
          source.geometry?.treat_as_character !== true,
      )
      .map((drawing) => [key(drawing.section, drawing.drawingNode), drawing]),
  );
  if (!sources.size) return [];
  const holders = new Map();
  const textOwners = new Set();
  for (const { section, paragraph, drawingText, text } of content.paragraphs) {
    if (!drawingText) continue;
    const owner = key(section, drawingText.drawingNode);
    if (!sources.has(owner)) continue;
    holders.set(key(section, paragraph), owner);
    if (typeof text === 'string' && text.length) textOwners.add(owner);
  }
  for (const { section, hostParagraph } of content.tables ?? [])
    sources.delete(holders.get(key(section, hostParagraph)));
  return (layout.placedDrawings ?? [])
    .map((item) => ({ item, drawing: sources.get(key(item.section, item.drawingNode)) }))
    .filter(
      ({ item, drawing }) =>
        drawing &&
        item.behindTextbox !== true &&
        ((item.fill && item.fill.state !== 'none') ||
          (Number.isInteger(drawing.source.flow.z_order) &&
            textOwners.has(key(item.section, item.drawingNode)))),
    )
    .toSorted((a, b) => a.drawing.source.flow.z_order - b.drawing.source.flow.z_order)
    .map(({ item }) => item);
}
