// Scope the index to a projection. An edit may reuse a table object with
// different list members. A duplicate in one cell is still just one owner.
export function tableCellOwnerLookup({ firstListOnly = false } = {}) {
  const tables = new Map();
  return (table, listNode, paragraph) => {
    if (!table || !Number.isSafeInteger(listNode) || listNode < 0) return undefined;
    let lists = tables.get(table);
    if (!lists) {
      lists = new Map();
      for (const cell of table.cells ?? []) {
        const id = cell.listNode;
        if (firstListOnly && lists.has(id)) continue;
        let owners = lists.get(id);
        if (!owners) lists.set(id, (owners = new Map()));
        if (!Array.isArray(cell.paragraphs)) continue;
        // Mark collisions only between different cell entries, including
        // repeated references to the same cell in the table array.
        const members = cell.paragraphs.length > 1 ? new Set(cell.paragraphs) : cell.paragraphs;
        for (const member of members) owners.set(member, owners.has(member) ? null : cell);
      }
      tables.set(table, lists);
    }
    return lists.get(listNode)?.get(paragraph);
  };
}
