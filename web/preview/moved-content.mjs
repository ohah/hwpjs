// Two contents that follow each other. A paragraph that came in or went moves the numbers of the
// paragraphs behind it, and those of the elements in its section.
const PARAGRAPH = new Set([
  'paragraph',
  'hostParagraph',
  'nextMergeParagraph',
  'previousMergeParagraph',
  'captionParagraphs',
  'paragraphs',
]);
const NODE =
  /(?:^n|_n|N)odes?$|^(?:wrapper|chartWrapper|parentContainer|beginElement|root_anchor)$/;
const NODES = new Set([
  'sourceElement',
  'sourceControl',
  'body_owner',
  'bodyOwner',
  'owner_anchor',
]);
// What an edit makes possible or counts, which no line depends on.
const STATUS =
  /(?:Available|Version|Scope|Epoch|Revision|Pending)$|^(?:totalParagraphs|pictureStamp)$/;
// Titles, and what editing may do at a paragraph. The pages do not show them.
const UNSEEN = new Set([
  'label',
  'nextMergeParagraph',
  'previousMergeParagraph',
  'plainEditable',
  'anchorEditable',
  'anchoredSplitAvailable',
  'currentReference',
]);
// What is put on the pages when their lines already have a place.
const AFTERWARDS = new Set(['hwpxPageNumberSource', 'tableBorderSources', 'fillBrushReports']);
const plain = (value) => value !== null && typeof value === 'object';

/**
 * Finds the paragraphs that differ between two contents. `from` and `oldEnd`, `newEnd` bound them,
 * and `objects` lists the paragraphs that own an object which differs. Null when anything else than
 * paragraphs, their flows and objects changed.
 */
export function compareContents(before, after, report = () => {}) {
  const old = before.paragraphs,
    now = after.paragraphs,
    shift = now.length - old.length;
  const moves = { paragraphs: shift, from: Infinity, section: null, nodes: 0, firstNode: Infinity };
  const same = (one, two, key, section, moved) => {
    if (Object.is(one, two)) return true;
    // What a table tells of its height follows from its cells, and those are compared as well.
    if (typeof one === 'function' && typeof two === 'function') return true;
    if (typeof one === 'number' && typeof two === 'number') {
      if (moved && PARAGRAPH.has(key)) return two - one === shift;
      if (!NODE.test(key) && !NODES.has(key)) return false;
      if (section !== moves.section || (moves.nodes && two - one !== moves.nodes)) return false;
      moves.nodes = two - one;
      moves.firstNode = Math.min(moves.firstNode, one);
      return true;
    }
    if (!plain(one) || !plain(two) || Array.isArray(one) !== Array.isArray(two)) return false;
    if (Array.isArray(one))
      return (
        one.length === two.length &&
        one.every((item, index) => same(item, two[index], key, section, moved))
      );
    const keys = Object.keys(one);
    return (
      keys.length === Object.keys(two).length &&
      keys.every(
        (name) =>
          UNSEEN.has(name) ||
          (Object.hasOwn(two, name) && same(one[name], two[name], name, section, moved)),
      )
    );
  };
  const shorter = Math.min(old.length, now.length);
  let from = 0;
  while (from < shorter && same(old[from], now[from], '', old[from].section, false)) from++;
  if (from === shorter && !shift) from = -1;
  const place = from < 0 ? null : (old[from] ?? old.at(-1));
  moves.section = place?.section ?? null;
  let tail = 0;
  while (
    from >= 0 &&
    tail < shorter - from &&
    same(
      old[old.length - 1 - tail],
      now[now.length - 1 - tail],
      '',
      now.at(-1 - tail).section,
      true,
    )
  )
    tail++;
  const oldEnd = old.length - tail,
    newEnd = now.length - tail;
  moves.from = from < 0 ? Infinity : (old[oldEnd]?.paragraph ?? Infinity);
  const objects = new Set();
  const flows = (rows) => new Map(rows?.map((row) => [`${row.section}:${row.paragraph}`, row]));
  for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (AFTERWARDS.has(field) || field === 'paragraphs' || Object.is(before[field], after[field]))
      continue;
    const one = before[field],
      two = after[field];
    if (field === 'paragraphFlows' || field === 'currentParagraphFlows') {
      const known = flows(one);
      for (const [index, paragraph] of now.entries()) {
        if (from >= 0 && index >= from && index < newEnd) continue;
        const moved = from >= 0 && index >= newEnd;
        const { section, paragraph: number } = old[moved ? index - shift : index];
        const flow = known.get(`${section}:${number}`),
          next = two?.[index];
        if (next?.section !== paragraph.section || next?.paragraph !== paragraph.paragraph) {
          report(field);
          return null;
        }
        if (!flow || !same(flow, next, '', section, moved)) objects.add(index);
      }
      continue;
    }
    if (!plain(one) && !plain(two)) {
      if (STATUS.test(field)) continue;
      report(field);
      return null;
    }
    if (!Array.isArray(one) || !Array.isArray(two) || one.length !== two.length) {
      if (same(one, two, field, moves.section, false)) continue;
      report(field);
      return null;
    }
    for (const [index, item] of one.entries()) {
      const next = two[index];
      const own = item?.hostParagraph ?? item?.paragraph,
        section = item?.section ?? null;
      if (same(item, next, field, section, own >= moves.from)) continue;
      // A shape inside a group names its paragraph only further in.
      if (own === undefined && shift && same(item, next, field, section, true)) continue;
      const at = next?.hostParagraph ?? next?.paragraph;
      if (!Number.isInteger(at)) {
        report(field);
        return null;
      }
      objects.add(now.findIndex((row) => row.section === next.section && row.paragraph === at));
    }
  }
  if (objects.has(-1)) return null;
  // Lines keep the paragraph they show. These are the ones that stand for it now.
  const replaced = new Map();
  for (const [index, paragraph] of now.entries()) {
    if (from >= 0 && index >= from && index < newEnd) continue;
    const known = old[from >= 0 && index >= newEnd ? index - shift : index];
    if (known !== paragraph) replaced.set(known, paragraph);
  }
  return { from, oldEnd, newEnd, objects, moves, replaced };
}

/** Rows and boxes of a page name what they show by its numbers. These are the ones it has now. */
export function moveNumbers(moves, replaced) {
  if (!moves.paragraphs && !moves.nodes && !replaced.size) return (item) => item;
  // Places inside a line, and settings shared by many lines, hold no such number.
  const still = new Set(['boundaries', 'referenceBoxes', 'paragraphShape', 'tabPlacements']);
  const move = (value, key, section) => {
    if (typeof value === 'number') {
      if (PARAGRAPH.has(key)) return value >= moves.from ? value + moves.paragraphs : value;
      if (section !== moves.section || (!NODE.test(key) && !NODES.has(key))) return value;
      return value >= moves.firstNode ? value + moves.nodes : value;
    }
    if (key === 'label' && typeof value === 'string')
      return value.replace(/문단 (\d+)/, (text, ordinal) =>
        ordinal - 1 >= moves.from ? `문단 ${Number(ordinal) + moves.paragraphs}` : text,
      );
    if (!plain(value)) return value;
    const own = replaced.get(value);
    if (own) return own;
    if (Array.isArray(value)) {
      let changed = null;
      for (let index = 0; index < value.length; index++) {
        const next = move(value[index], key, section);
        if (next !== value[index]) (changed ??= [...value])[index] = next;
      }
      return changed ?? value;
    }
    const inside = Number.isInteger(value.section) ? value.section : section;
    let changed = null;
    for (const name of Object.keys(value)) {
      if (still.has(name)) continue;
      const next = move(value[name], name, inside);
      if (next !== value[name]) (changed ??= { ...value })[name] = next;
    }
    return changed ?? value;
  };
  return (item) => move(item, '', null);
}
