const key = (section, value) => `${section}:${value}`;

/**
 * A caption above or below a table may hold another table. The layouts measure captions of text
 * only, so such a caption goes into the text around its owner, where its lines and its table stand
 * in the same order. Returns the same content when no caption is of that kind.
 */
export function captionTablesInFlow(content) {
  const tables = Array.isArray(content.tables) ? content.tables : [];
  if (!tables.some((table) => table.sourceCaption)) return content;
  const paragraphs = new Map(content.paragraphs.map((p) => [key(p.section, p.paragraph), p]));
  const inside = new Map();
  for (const table of tables) {
    const caption = paragraphs.get(key(table.section, table.hostParagraph))?.tableCaption;
    if (!caption) continue;
    const id = key(table.section, caption.tableNode);
    inside.set(id, [...(inside.get(id) ?? []), table]);
  }
  const moved = new Map();
  for (const [id, held] of inside) {
    const owner = tables.find((table) => key(table.section, table.tableNode) === id);
    const list = content.paragraphs.filter(
      (p) => p.tableCaption && key(p.section, p.tableCaption.tableNode) === id,
    );
    const host = owner && paragraphs.get(key(owner.section, owner.hostParagraph));
    if (!host || host.tableCaption || ![2, 3].includes(owner.sourceCaption?.side)) continue;
    moved.set(id, { owner, host, list, held });
  }
  if (!moved.size) return content;
  const owners = new Set([...moved.values()].map(({ owner }) => owner));
  const parents = new Map(
    [...moved.values()].flatMap(({ held, owner }) =>
      held.map((table) => [
        table,
        {
          parentTableNode: owner.parentTableNode ?? null,
          ...(owner.parentListNode !== undefined && { parentListNode: owner.parentListNode }),
        },
      ]),
    ),
  );
  const places = new Map(
    [...moved.values()].flatMap(({ list, host }) => list.map((p) => [p, host])),
  );
  const order = (list) =>
    list.flatMap((paragraph) => {
      const own = [...moved.values()].find(({ host }) => host === paragraph);
      if (places.has(paragraph)) return [];
      if (!own) return [paragraph];
      return own.owner.sourceCaption.side === 2
        ? [...own.list, paragraph]
        : [paragraph, ...own.list];
    });
  const flows = new Map(
    (content.paragraphFlows ?? []).map((flow) => [key(flow.section, flow.paragraph), flow]),
  );
  return {
    ...content,
    paragraphs: order(content.paragraphs).map((paragraph) => {
      const host = places.get(paragraph);
      if (!host) return paragraph;
      const { tableCaption: _caption, ...rest } = paragraph;
      return {
        ...rest,
        selectionOwner: host.selectionOwner,
        ...(host.tableCell && { tableCell: host.tableCell }),
      };
    }),
    ...(content.paragraphFlows && {
      paragraphFlows: content.paragraphFlows.map((flow) => {
        const paragraph = paragraphs.get(key(flow.section, flow.paragraph));
        const host = places.get(paragraph);
        if (!host) return flow;
        const own = flows.get(key(host.section, host.paragraph));
        return { ...flow, host: own?.host, top_level: own?.top_level };
      }),
    }),
    tables: tables.map((table) => ({
      ...table,
      ...(owners.has(table) && { sourceCaption: null, captionParagraphs: [] }),
      ...parents.get(table),
      cells: table.cells.map((cell) => ({
        ...cell,
        paragraphs: order(cell.paragraphs.map((id) => paragraphs.get(key(table.section, id)))).map(
          (p) => p?.paragraph,
        ),
      })),
    })),
  };
}
