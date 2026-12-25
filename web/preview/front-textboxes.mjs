const key = (section, node) => `${section}:${node}`;

/**
 * Filled shapes in front of the text, from the lowest to the highest. Each hides the text under it,
 * so its fill and its own lines are painted after the lines of the page. One that holds a table
 * stays with the page, which paints the table.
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
  for (const { section, paragraph, drawingText } of content.paragraphs)
    if (drawingText && sources.has(key(section, drawingText.drawingNode)))
      holders.set(key(section, paragraph), key(section, drawingText.drawingNode));
  for (const { section, hostParagraph } of content.tables ?? [])
    sources.delete(holders.get(key(section, hostParagraph)));
  return (layout.placedDrawings ?? [])
    .map((item) => ({ item, drawing: sources.get(key(item.section, item.drawingNode)) }))
    .filter(
      ({ item, drawing }) =>
        drawing && item.behindTextbox !== true && item.fill && item.fill.state !== 'none',
    )
    .toSorted((a, b) => a.drawing.source.flow.z_order - b.drawing.source.flow.z_order)
    .map(({ item }) => item);
}
