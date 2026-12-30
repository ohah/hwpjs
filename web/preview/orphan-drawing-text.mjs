const key = (section, node) => `${section}:${node}`;
const SHAPES = [
  ['drawings', (item) => item.drawingNode],
  ['curveTextSources', (item) => item.curveNode],
  ['pictures', (item) => item.pictureNode],
  ['containers', (item) => item.containerNode],
  ['oles', (item) => item.oleNode],
  ['ellipses', (item) => item.source?.node ?? item.node],
  ['polygons', (item) => item.drawingNode],
  ['rectangles', (item) => item.drawingNode],
  ['lines', (item) => item.lineNode],
];

/**
 * The document without the text of shapes that could not be read. Such text has no place on the
 * pages, and must not keep the rest of the document from them.
 */
export function withoutOrphanText(content) {
  const texts = content.paragraphs.filter((row) => row.drawingText || row.drawingCaption);
  if (!texts.length) return { content, orphans: [] };
  if (content.format === 'hwp5') {
    const labels = content.hwp5EllipseLabels;
    if (!labels?.length) return { content, orphans: [] };
    const separate = new Set(
      texts
        .filter((p) =>
          labels.some(
            (l) =>
              l.section === p.section &&
              l.paragraph === p.paragraph &&
              p.drawingText?.drawingNode === l.drawingNode &&
              p.drawingText.listNode === l.listNode,
          ),
        )
        .map((p) => key(p.section, p.paragraph)),
    );
    const keep = (p) => !separate.has(key(p.section, p.paragraph));
    return {
      content: {
        ...content,
        paragraphs: content.paragraphs.filter(keep),
        paragraphFlows: content.paragraphFlows?.filter(keep),
      },
      orphans: [],
    };
  }
  const known = new Set();
  for (const [kind, node] of SHAPES)
    for (const item of content[kind] ?? []) known.add(key(item.section, node(item)));
  const drawn = new Set(
    (content.drawings ?? []).map((item) => key(item.section, item.drawingNode)),
  );
  const unread = new Set(
    (content.drawingTextSnapshotErrors ?? [])
      .map((error) => key(error.section, error.drawingNode))
      .filter((id) => !drawn.has(id)),
  );
  const orphans = new Map(),
    removed = new Set();
  for (const row of texts) {
    const node = row.drawingText?.drawingNode ?? row.drawingCaption.drawingNode,
      id = key(row.section, node);
    if (known.has(id) && !unread.has(id)) continue;
    removed.add(key(row.section, row.paragraph));
    orphans.set(id, { section: row.section, node, kind: 'drawings' });
  }
  if (!removed.size) return { content, orphans: [] };
  return {
    content: {
      ...content,
      paragraphs: content.paragraphs.filter((row) => !removed.has(key(row.section, row.paragraph))),
      paragraphFlows: content.paragraphFlows?.filter(
        (row) => !removed.has(key(row.section, row.paragraph)),
      ),
      drawingTextSnapshotErrors: (content.drawingTextSnapshotErrors ?? []).filter(
        (error) => !orphans.has(key(error.section, error.drawingNode)),
      ),
    },
    orphans: [...orphans.values()],
  };
}
