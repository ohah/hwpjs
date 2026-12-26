const key = (section, value) => `${section}:${value}`;
const OWN = ['tableCell', 'tableCaption', 'drawingCaption', 'drawingText'];

const flowsOf = (content) => (content.paragraphFlows ? 'paragraphFlows' : 'currentParagraphFlows');

/** The paragraphs of the captions, each with the one that holds its equation. */
function equationCaptions(content) {
  const flowKey = flowsOf(content);
  const captions = new Map();
  if (!content[flowKey] || !content.paragraphs?.some((row) => row.equations?.length))
    return captions;
  const flows = new Map(content[flowKey].map((flow) => [key(flow.section, flow.paragraph), flow]));
  let host = null;
  for (const paragraph of content.paragraphs) {
    const flow = flows.get(key(paragraph.section, paragraph.paragraph));
    const inside =
      flow?.host === 'other' &&
      !flow.memo_context &&
      !flow.note_context &&
      (flow.memo_index ?? null) === null &&
      !OWN.some((name) => paragraph[name]);
    if (host && inside) {
      host.first ??= flow.source_node;
      captions.set(key(paragraph.section, paragraph.paragraph), { ...host, own: flow });
    } else
      host =
        paragraph.equations?.length && (flow?.host === 'body' || paragraph.tableCell)
          ? { paragraph, flow }
          : null;
  }
  return captions;
}

/**
 * Names the caption that a paragraph belongs to, so that a caret can stand in it. The rows of the
 * content take the name themselves when `shared` is false.
 */
export function attachEquationCaptionOwners(content, shared = true) {
  const captions = equationCaptions(content);
  if (!captions.size) return content;
  const owner = (row) => {
    const caption = captions.get(key(row.section, row.paragraph));
    if (!caption || row.selectionOwner != null || row.clipped) return null;
    const control = caption.own.parent_node ?? caption.paragraph.equations[0].node;
    const list = caption.own.list_node ?? caption.first;
    return control < list ? `section:${row.section}:drawing:${control}:caption:list:${list}` : null;
  };
  if (!shared) {
    for (const row of content.paragraphs) row.selectionOwner = owner(row) ?? row.selectionOwner;
    return content;
  }
  return {
    ...content,
    paragraphs: content.paragraphs.map((row) => {
      const selectionOwner = owner(row);
      return selectionOwner ? { ...row, selectionOwner } : row;
    }),
  };
}

/**
 * The caption of an equation on a line of the text. No layout knows it, so its paragraphs follow
 * the paragraph that holds the equation, in the body or in the same cell. Returns the same content
 * when no equation has a caption.
 */
export function equationCaptionsInFlow(content) {
  const flowKey = flowsOf(content);
  const captions = equationCaptions(content);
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
