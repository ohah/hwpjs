const owner = (flow) =>
  flow.top_level ? 'body' : Number.isInteger(flow.list_node) ? flow.list_node : null;

/**
 * Each paragraph's next one in the same body, cell or note. The flat section
 * list puts the paragraphs of a table right after the paragraph that holds it.
 */
export function hwp5MergeNeighbors(flows) {
  const last = new Map(),
    next = new Map();
  for (const flow of flows) {
    const list = owner(flow);
    if (list === null) continue;
    if (last.has(list)) next.set(last.get(list), flow.paragraph);
    last.set(list, flow.paragraph);
  }
  return next;
}

/**
 * Only pairs that are not adjacent in the flat list need an explicit neighbour. The first and the
 * last paragraph of a list have none (null), so that a key there does nothing.
 */
export function attachHwp5MergeNeighbors(content, section, flows) {
  const rows = new Map(
    content.paragraphs.filter((row) => row.section === section).map((row) => [row.paragraph, row]),
  );
  const next = hwp5MergeNeighbors(flows),
    followers = new Set(next.values());
  for (const [left, right] of next) {
    if (right === left + 1) continue;
    if (rows.has(left)) rows.get(left).nextMergeParagraph = right;
    if (rows.has(right)) rows.get(right).previousMergeParagraph = left;
  }
  for (const flow of flows) {
    const row = owner(flow) === null ? undefined : rows.get(flow.paragraph);
    if (!row) continue;
    if (!next.has(flow.paragraph)) row.nextMergeParagraph = null;
    if (!followers.has(flow.paragraph)) row.previousMergeParagraph = null;
  }
}
