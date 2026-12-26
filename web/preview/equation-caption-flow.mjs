const key = (section, value) => `${section}:${value}`;
const OWN = ['tableCell', 'tableCaption', 'drawingCaption', 'drawingText'];

/**
 * The caption of an equation on a line of the text. No layout knows it, so its paragraphs follow
 * the paragraph that holds the equation, in the body or in the same cell. Returns the same content
 * when no equation has a caption.
 */
export function equationCaptionsInFlow(content) {
  const flowKey = content.paragraphFlows ? 'paragraphFlows' : 'currentParagraphFlows';
  if (!content[flowKey] || !content.paragraphs?.some((row) => row.equations?.length))
    return content;
  const flows = new Map(content[flowKey].map((flow) => [key(flow.section, flow.paragraph), flow]));
  const captions = new Map();
  let host = null;
  for (const paragraph of content.paragraphs) {
    const flow = flows.get(key(paragraph.section, paragraph.paragraph));
    const inside =
      flow?.host === 'other' &&
      !flow.memo_context &&
      !flow.note_context &&
      (flow.memo_index ?? null) === null &&
      !OWN.some((name) => paragraph[name]);
    if (host && inside) captions.set(key(paragraph.section, paragraph.paragraph), host);
    else
      host =
        paragraph.equations?.length && (flow?.host === 'body' || paragraph.tableCell)
          ? { paragraph, flow }
          : null;
  }
  if (!captions.size) return content;
  const behind = new Map();
  for (const [id, { paragraph }] of captions) {
    const own = key(paragraph.section, paragraph.paragraph);
    behind.set(own, [...(behind.get(own) ?? []), Number(id.slice(id.indexOf(':') + 1))]);
  }
  return {
    ...content,
    paragraphs: content.paragraphs.map((row) => {
      const own = captions.get(key(row.section, row.paragraph));
      if (!own) return row;
      const { selectionOwner, tableCell } = own.paragraph;
      return { ...row, selectionOwner, ...(tableCell && { tableCell }) };
    }),
    [flowKey]: content[flowKey].map((flow) => {
      const own = captions.get(key(flow.section, flow.paragraph));
      return own
        ? {
            ...own.flow,
            paragraph: flow.paragraph,
            source_node: flow.source_node,
            ...(Object.hasOwn(flow, 'template_node') && { template_node: flow.template_node }),
            page_break: false,
            column_break: false,
            ...(Object.hasOwn(own.flow, 'column_changes') && { column_changes: [] }),
            ...(Object.hasOwn(own.flow, 'section_break') && {
              break_flags: 0,
              section_break: false,
              multicolumn_break: false,
            }),
          }
        : flow;
    }),
    ...(content.tables && {
      tables: content.tables.map((table) =>
        table.cells?.some((cell) =>
          cell.paragraphs?.some((paragraph) => behind.has(key(table.section, paragraph))),
        )
          ? {
              ...table,
              cells: table.cells.map((cell) => ({
                ...cell,
                paragraphs: cell.paragraphs.flatMap((paragraph) => [
                  paragraph,
                  ...(behind.get(key(table.section, paragraph)) ?? []),
                ]),
              })),
            }
          : table,
      ),
    }),
  };
}
