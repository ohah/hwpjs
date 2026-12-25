const key = (section, value) => `${section}:${value}`;

/**
 * The caption of a chart on a line of the text. The layouts know captions of pictures and tables
 * only, so the paragraphs of this one go into the text right above or below the line of the
 * chart. Returns the same content when no chart has a caption.
 */
export function chartCaptionsInFlow(content) {
  const sides = new Map(
    (content.oles ?? [])
      .filter(
        ({ representation, source }) =>
          representation === 'chart-alternative' &&
          source?.geometry?.treat_as_character === true &&
          ['top', 'bottom'].includes(source.caption_side),
      )
      .map((ole) => [key(ole.section, ole.paragraph), ole.source.caption_side]),
  );
  if (!sides.size) return content;
  const flows = new Map(
    (content.paragraphFlows ?? []).map((flow) => [key(flow.section, flow.paragraph), flow]),
  );
  // The paragraphs of a caption come right behind the one that holds its object.
  const captions = new Map();
  let host = null;
  for (const paragraph of content.paragraphs) {
    const id = key(paragraph.section, paragraph.paragraph);
    const flow = flows.get(id);
    if (sides.has(id) && flow?.host === 'body') host = { paragraph, flow, side: sides.get(id) };
    else if (
      host &&
      flow?.host === 'other' &&
      !flow.memo_context &&
      !['tableCell', 'tableCaption', 'drawingCaption', 'drawingText'].some(
        (name) => paragraph[name],
      )
    )
      captions.set(paragraph, host);
    else host = null;
  }
  if (!captions.size) return content;
  const above = new Map();
  for (const [paragraph, { paragraph: owner, side }] of captions)
    if (side === 'top') above.set(owner, [...(above.get(owner) ?? []), paragraph]);
  const owners = new Map([...captions].map(([p, own]) => [key(p.section, p.paragraph), own]));
  return {
    ...content,
    paragraphs: content.paragraphs.flatMap((paragraph) => {
      const own = captions.get(paragraph);
      if (own?.side === 'top') return [];
      return [...(above.get(paragraph) ?? []), paragraph].map((row) => {
        const { paragraph: holder } = captions.get(row) ?? {};
        return holder ? { ...row, selectionOwner: holder.selectionOwner } : row;
      });
    }),
    paragraphFlows: content.paragraphFlows.map((flow) => {
      const own = owners.get(key(flow.section, flow.paragraph));
      return own
        ? {
            ...own.flow,
            paragraph: flow.paragraph,
            source_node: flow.source_node,
            page_break: false,
            column_break: false,
            column_changes: [],
          }
        : flow;
    }),
  };
}
