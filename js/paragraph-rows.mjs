const indexes = new WeakMap();
const at = (section, paragraph) => `${section}:${paragraph}`;

function index(rows) {
  let found = indexes.get(rows);
  if (found !== undefined) return found;
  found = new Map();
  for (const row of rows) {
    // Something that may still change is looked through each time.
    if (!Object.isFrozen(row)) {
      found = null;
      break;
    }
    const key = at(row.section, row.paragraph),
      same = found.get(key);
    if (same) same.push(row);
    else found.set(key, [row]);
  }
  indexes.set(rows, found);
  return found;
}

/**
 * The rows with the numbers of one paragraph, as a filter would give them. A display content is
 * frozen, and a dozen tools ask it for the same paragraph after every letter.
 */
export function paragraphRows(rows, section, paragraph) {
  const found = Array.isArray(rows) && Object.isFrozen(rows) ? index(rows) : null;
  if (found) return found.get(at(section, paragraph))?.slice() ?? [];
  return rows?.filter((row) => row.section === section && row.paragraph === paragraph);
}
