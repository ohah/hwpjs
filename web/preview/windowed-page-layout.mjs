import { cutPaperSections } from './wide-table-paper.mjs';
import { compareContents, moveNumbers } from './moved-content.mjs';

// After an edit the pages in front of it stay, and so do those behind it as soon as one begins with
// the line it began with before. Only the pages between are laid out again: as a document of their
// own, whose pages in front hold nothing. The same small document with the old text has to give the
// old pages first. A document that lays out differently in parts fails that and is laid out whole.
const MAX_PAGES = 24;
const MAX_COMPANIONS = 600;
const COMPANION_SHARE = 6;
const FEW_COMPANIONS = 2;
// So many pages are laid out at a time while nobody waits for them.
const STEP_PAGES = 8;
const BACK_PAGES = 12;
const id = (section, paragraph) => `${section}:${paragraph}`;
const nodeId = (section, node) => `${section}:${node}`;
const AREAS = new Set(['header', 'footer']);
// Counts of tries, which differ between a part and the whole.
const COUNTS = /Iterations$/;
const itemParagraph = (item) => item.hostParagraph ?? item.paragraph ?? undefined;
const itemNodes = (item) =>
  [
    'tableNode',
    'drawingNode',
    'pictureNode',
    'containerNode',
    'node',
    'rootNode',
    'objectNode',
    'noteNode',
    'listNode',
  ].flatMap((key) => (Number.isInteger(item[key]) ? [item[key]] : []));

function sameValue(one, two) {
  if (Object.is(one, two)) return true;
  if (typeof one === 'number' && typeof two === 'number') return Math.abs(one - two) < 1e-6;
  if (!one || !two || typeof one !== 'object' || typeof two !== 'object') return false;
  if (Array.isArray(one) !== Array.isArray(two)) return false;
  // The place of an item in its line is found after the pages. The number of a table only leads from
  // a line to its table while the pages are made, and counts the tables of one section or of all.
  const own = (value) =>
    Object.keys(value).filter(
      (key) => value[key] !== undefined && key !== 'lineItems' && key !== 'tableIndex',
    );
  const keys = own(one);
  return keys.length === own(two).length && keys.every((key) => sameValue(one[key], two[key]));
}

/** The paragraphs of the body with everything that hangs from each, in the order of the text. */
export function bodyOutline(content) {
  const flows = content.paragraphFlows;
  if (!Array.isArray(flows) || flows.length !== content.paragraphs.length) return null;
  const starts = [],
    owner = new Map(),
    areas = new Set();
  for (const [index, paragraph] of content.paragraphs.entries()) {
    const flow = flows[index];
    if (flow.section !== paragraph.section || flow.paragraph !== paragraph.paragraph) return null;
    const last = starts.at(-1);
    const top =
      flow.top_level === true &&
      flow.host === 'body' &&
      !paragraph.tableCell &&
      !paragraph.tableCaption &&
      !paragraph.drawingText &&
      !paragraph.drawingCaption;
    if (top) starts.push(index);
    else if (last === undefined) return null;
    if (AREAS.has(flow.host)) areas.add(starts.length - 1);
    const key = id(paragraph.section, paragraph.paragraph);
    if (owner.has(key)) return null;
    owner.set(key, starts.length - 1);
  }
  return { starts, owner, areas, length: content.paragraphs.length };
}

/** For each page the first and the last paragraph of the body that has something on it. */
function pageSpans(layout, outline) {
  const spans = layout.pages.map(() => ({ first: Infinity, last: -1 }));
  for (const row of layout.rows) {
    if (row.pageArea || !Number.isInteger(row.paragraph)) continue;
    const own = outline.owner.get(id(row.section, row.paragraph)),
      span = spans[row.pageOrdinal];
    if (own === undefined || !span) return null;
    // A page may keep the space above its first paragraph, or leave it out.
    span.spaced ??= row.kind === 'gap';
    span.first = Math.min(span.first, own);
    span.last = Math.max(span.last, own);
  }
  let seen = -1;
  for (const span of spans) {
    // A page begins cleanly when none of its paragraphs began on an earlier one.
    span.clean = span.first > seen;
    span.before = seen;

    seen = Math.max(seen, span.last);
  }
  return spans;
}

/** An empty page for each page in front of the part, so that the part keeps its places. */
function emptyPages(content, outline, sections) {
  const wanted = new Map();
  for (const section of sections) wanted.set(section, (wanted.get(section) ?? 0) + 1);
  const paragraphs = [],
    flows = [];
  let unused = content.paragraphs.reduce((most, row) => Math.max(most, row.paragraph), 0) + 1;
  for (const [section, count] of wanted) {
    const first = outline.starts.find((at) => {
      const row = content.paragraphs[at];
      return row.section === section && row.paragraphShape && row.characterRanges?.length;
    });
    if (first === undefined) return null;
    const model = content.paragraphs[first],
      { paragraphShape: shape } = model;
    const own = Array.from({ length: count }, () => unused++);
    const kept = { ...model };
    delete kept.numberingLabel;
    for (const [index, paragraph] of own.entries()) {
      paragraphs.push({
        ...kept,
        paragraph,
        text: '',
        tabSources: null,
        fieldLabels: [],
        automaticNumbers: [],
        automaticNumberPrefixes: [],
        dutmal: [],
        equations: [],
        equationPaint: [],
        characterRanges: [
          {
            start: 0,
            end: 0,
            charShapeId: model.characterRanges[0].charShapeId,
            insertion: true,
          },
        ],
        paragraphShape: {
          ...shape,
          before: 0,
          after: 0,
          indent: 0,
          ...(shape.heading && {
            heading: { kind: 'none', marker: null, id: null, level: null, placement: null },
          }),
          breakSettings: {
            ...shape.breakSettings,
            keep_with_next: false,
            keep_lines: false,
            widow_orphan: false,
            page_break_before: false,
          },
        },
      });
      flows.push({
        ...content.paragraphFlows[first],
        paragraph,
        page_break: index > 0,
        column_break: false,
        page_area: null,
        empty_line_eligible: false,
      });
    }
  }
  return { paragraphs, flows };
}

const ownParagraph = (item) =>
  item.hostParagraph ??
  item.paragraph ??
  (Number.isInteger(item.source?.owner?.paragraph) ? item.source.owner.paragraph - 1 : undefined);

const OBJECTS = [
  'tables',
  'pictures',
  'drawings',
  'lines',
  'rectangles',
  'containers',
  'ellipses',
  'polygons',
  'connectors',
  'curveTextSources',
  'oles',
  'chartTargets',
  'formulas',
  'noteBodies',
];

/** What makes the layout of a whole document take one way or the other. */
function objectTrait(field, item, host) {
  const source =
    item.sourceGeometry ?? item.source?.common ?? item.source ?? item.placement ?? item;
  const geometry = source.geometry ?? item.geometry ?? source,
    flow = source.flow ?? item.flow ?? source,
    position = source.position ?? item.position ?? {};
  return [
    field,
    host,
    item.kind,
    geometry.treat_as_character ?? geometry.treatAsCharacter ?? position.treat_as_character,
    flow.text_wrap ?? flow.textWrap,
    position.vertical_relative_to ?? position.verticalRelativeTo,
    item.pagination?.page_break,
    position.vertical_relative ?? source.vertical_relative,
    position.horizontal_relative ?? source.horizontal_relative,
    source.vertical_alignment,
    Math.sign(geometry.vertical_offset ?? 0),
    source.flow_with_text,
    Boolean(item.sourceCaption ?? item.caption),
    Number.isInteger(item.parentTableNode),
  ].join();
}

/** The paragraphs of the body that hold each kind of object. Sections are laid out one by one. */
function traitOwners({ content, outline }) {
  const rows = new Map(content.paragraphs.map((row) => [id(row.section, row.paragraph), row])),
    traits = new Map();
  const size = (own) => (outline.starts[own + 1] ?? outline.length) - outline.starts[own],
    sectionOf = (own) => content.paragraphs[outline.starts[own]].section;
  const add = (trait, own, section = sectionOf(own)) => {
    const known = traits.get(trait) ?? { section, all: [] };
    known.all.push(own);
    traits.set(trait, known);
  };
  for (const field of OBJECTS)
    for (const item of Array.isArray(content[field]) ? content[field] : []) {
      const key = id(item?.section, ownParagraph(item ?? {})),
        own = outline.owner.get(key),
        row = rows.get(key);
      if (own === undefined) continue;
      const host = [
        row.tableCell ? 'cell' : row.drawingText ? 'text' : 'body',
        // Words beside an object, and other objects, are laid out in ways of their own.
        row.text.replace(/[^\ufffc]+/gu, 'a').slice(0, 3),
      ].join();
      const trait = objectTrait(field, item, host);
      add([row.section, trait].join(), own);
      // Some ways are chosen once for all sections.
      add(trait, own, null);
    }
  for (const own of outline.areas) add([sectionOf(own), 'area'].join(), own);
  const limit = Math.max(MAX_COMPANIONS, outline.length / COMPANION_SHARE);
  return { traits, size, sectionOf, limit };
}

/** Paragraphs that stand behind the part, so that it holds every kind of object of the whole. */
function companions({ traits, size, sectionOf, limit }, first, last, near) {
  const [from, to] = [sectionOf(first), sectionOf(last)],
    missing = [];
  for (const { section, all } of traits.values()) {
    if (section === null ? near : section < from || section > to) continue;
    if (all.some((own) => own >= first && own <= last)) continue;
    // What a section in front holds would stand in front of the part, and push it on.
    const later = section === null ? all.filter((own) => sectionOf(own) >= from) : all;
    if (later.length) missing.push(later);
  }
  // Those with the most kinds that are still missing come first, for the fewest paragraphs.
  const chosen = new Set();
  let left = missing,
    count = 0;
  while (left.length) {
    const kinds = new Map();
    for (const all of left)
      for (const own of new Set(all)) kinds.set(own, (kinds.get(own) ?? 0) + 1);
    let best;
    for (const [own, found] of kinds) {
      const cost = (size(own) + 2) / found;
      if (!best || cost < best.cost) best = { own, cost };
    }
    chosen.add(best.own);
    count += size(best.own);
    if (count > limit) return null;
    left = left.filter((all) => !all.includes(best.own));
  }
  return [...chosen].toSorted((a, b) => a - b);
}

/** The paragraphs of the body from `first` to `last` with their objects, behind empty pages. */
function partOfContent(content, outline, { first, last, sections, natural, extra }) {
  const start = outline.starts[first],
    end = outline.starts[last + 1] ?? outline.length;
  const paragraphs = content.paragraphs.slice(start, end),
    flows = content.paragraphFlows.slice(start, end),
    originals = new Map();
  if (sections.length) {
    const [paragraph, flow] = [paragraphs[0], flows[0]];
    if (paragraph.section === sections.at(-1) && flow.page_break !== true) {
      flows[0] = { ...flow, page_break: true, column_break: false };
      originals.set(flows[0], flow);
      // A page that begins by itself leaves out the space above its first paragraph.
      if (natural && paragraph.paragraphShape?.before) {
        const paragraphShape = { ...paragraph.paragraphShape, before: 0 };
        paragraphs[0] = { ...paragraph, paragraphShape };
        originals.set(paragraphShape, paragraph.paragraphShape);
        originals.set(paragraphs[0], paragraph);
      }
    }
  }
  const inside = new Set(paragraphs.map((row) => id(row.section, row.paragraph)));
  const behind = new Set();
  for (const own of extra) {
    const from = outline.starts[own],
      to = outline.starts[own + 1] ?? outline.length;
    for (let at = from; at < to; at++) {
      const row = content.paragraphs[at];
      behind.add(id(row.section, row.paragraph));
      paragraphs.push(row);
      flows.push(
        at === from
          ? { ...content.paragraphFlows[at], page_break: true, column_break: false }
          : content.paragraphFlows[at],
      );
    }
  }
  const empty = emptyPages(content, outline, sections);
  if (!empty) return null;
  const used = new Set([...sections, ...paragraphs.map((row) => row.section)]);
  const behindNodes = new Set();
  const holds = (item) => {
    const key = id(item.section, ownParagraph(item));
    if (inside.has(key)) return true;
    if (!behind.has(key)) return false;
    for (const [name, node] of Object.entries(item))
      if (name === 'node' || name.endsWith('Node')) behindNodes.add(nodeId(item.section, node));
    return true;
  };
  const part = { ...content };
  for (const [field, items] of Object.entries(content)) {
    if (!Array.isArray(items) || !items.length || field.endsWith('Flows')) continue;
    if (field === 'pageSettings')
      part[field] = items.filter((item) => used.has(item.section_ordinal));
    else if (items.some((item) => item && Number.isInteger(ownParagraph(item))))
      part[field] = items.filter(holds);
  }
  const containers = new Set(
    (part.containers ?? []).map((item) => nodeId(item.section, item.containerNode)),
  );
  for (const field of ['groupRectangles', 'groupCurves'])
    if (part[field]?.length)
      part[field] = part[field].filter((item) =>
        containers.has(
          nodeId(item.section, item.parentContainer ?? item.source?.group_context?.root_anchor),
        ),
      );
  part.paragraphs = [...empty.paragraphs, ...paragraphs];
  part.paragraphFlows = [...empty.flows, ...flows];
  if (content.currentParagraphFlows) part.currentParagraphFlows = part.paragraphFlows;
  // Lines count the tables that stand in the body. One inside another is part of that one.
  const outer = (tables) =>
    (tables ?? []).filter((table) => (table.parentTableNode ?? null) === null);
  const all = outer(content.tables),
    places = new Map(all.map((table, index) => [table, index])),
    tables = outer(part.tables).map((table) => places.get(table));
  return {
    content: part,
    inside,
    behind,
    behindNodes,
    originals,
    tables,
    more: all.length - tables.length,
  };
}

/**
 * Some ways of laying out note on each line where it stood before an object moved it. The whole
 * document may take such a way for an object that the part does not hold.
 */
function markLines(rows, sections) {
  return rows.map((row) => {
    const marked = sections.has(row.section);
    if (
      row.pageArea ||
      row.tableCell ||
      row.noteNode !== undefined ||
      row.listNode !== undefined ||
      (row.flowAnchorY !== undefined) === marked
    )
      return row;
    if (marked) return { ...row, flowAnchorY: row.y };
    const { flowAnchorY, ...rest } = row;
    return flowAnchorY === row.y ? rest : row;
  });
}

/** What the part laid out, in the numbers and with the paragraphs of the whole document. */
function finishPart(part, layout, { marked, ruled }) {
  const { originals, tables, more } = part;
  const finish = (value, key) => {
    if (key === 'tableIndex' && Number.isInteger(value)) return tables[value] ?? value + more;
    if (value === null || typeof value !== 'object') return value;
    const own = originals.get(value);
    if (own) return own;
    if (Array.isArray(value)) {
      if (typeof value[0] !== 'object') return value;
      let changed = null;
      for (let index = 0; index < value.length; index++) {
        const next = finish(value[index], '');
        if (next !== value[index]) (changed ??= [...value])[index] = next;
      }
      return changed ?? value;
    }
    let changed = null;
    for (const name of Object.keys(value)) {
      const next = finish(value[name], name);
      if (next !== value[name]) (changed ??= { ...value })[name] = next;
    }
    return changed ?? value;
  };
  const result = { ...layout };
  for (const [key, items] of Object.entries(layout))
    if (Array.isArray(items) && key !== 'pages')
      result[key] = items.map((item) =>
        item && originals.has(item) ? originals.get(item) : finish(item, ''),
      );
  result.rows = markLines(result.rows, marked);
  if (result.noteSeparators)
    result.noteSeparators = result.noteSeparators.map((item) =>
      ruled && item.section === undefined
        ? {
            ...item,
            section: layout.rows.find((row) => row.pageOrdinal === item.pageOrdinal)?.section,
          }
        : item,
    );
  return result;
}

/** The paragraph of the body that an object or a list belongs to, by its element. */
function nodeOwners(content, outline) {
  const owners = new Map(),
    set = (section, node, own) => {
      if (Number.isInteger(node) && own !== undefined) owners.set(nodeId(section, node), own);
    };
  for (const paragraph of content.paragraphs) {
    const own = outline.owner.get(id(paragraph.section, paragraph.paragraph));
    for (const list of [
      paragraph.tableCell,
      paragraph.tableCaption,
      paragraph.drawingText,
      paragraph.drawingCaption,
      paragraph.note,
    ])
      if (list)
        for (const [key, node] of Object.entries(list))
          if (key.endsWith('Node')) set(paragraph.section, node, own);
  }
  for (const [field, items] of Object.entries(content)) {
    if (!Array.isArray(items) || field.endsWith('Flows') || field === 'paragraphs') continue;
    for (const item of items) {
      if (!item || typeof item !== 'object') continue;
      const own = outline.owner.get(id(item.section, ownParagraph(item)));
      if (own === undefined) continue;
      for (const [key, node] of Object.entries(item))
        if (/^node$|Node$/.test(key) && node !== null) set(item.section, node, own);
      set(item.section, item.owner?.anchorNode, own);
      set(item.section, item.source?.owner?.anchor_node, own);
      for (const cell of item.cells ?? []) set(item.section, cell.listNode, own);
    }
  }
  for (const item of content.groupRectangles ?? [])
    set(item.section, item.rectangleNode, owners.get(nodeId(item.section, item.parentContainer)));
  return owners;
}

function prepareBasis(basis) {
  if (basis.outline !== undefined) return basis.outline;
  basis.outline = bodyOutline(basis.content);
  basis.spans = basis.outline && pageSpans(basis.layout, basis.outline);
  if (basis.spans) basis.nodes = nodeOwners(basis.content, basis.outline);
  basis.ruled = basis.layout.noteSeparators?.some((item) => item.section !== undefined) ?? false;
  basis.cut = cutPaperSections(basis.layout);
  basis.cutCells = cutCellSections(basis.layout, basis.content);
  basis.marked = new Set();
  for (const row of basis.layout.rows)
    if (row.flowAnchorY !== undefined) basis.marked.add(row.section);
  return basis.outline;
}

/**
 * The sections whose tables are laid out as those that may part within a cell. One such table has
 * all tables of its section laid out so, and then a line names its one table in a list.
 */
function cutCellSections(layout, content) {
  const tables = new Map(),
    sections = new Set();
  for (const { section, hostParagraph } of content.tables ?? []) {
    const key = id(section, hostParagraph);
    tables.set(key, (tables.get(key) ?? 0) + 1);
  }
  for (const row of layout.rows)
    if (row.inlineTableAnchors?.length === 1 && tables.get(id(row.section, row.paragraph)) === 1)
      sections.add(row.section);
  return sections;
}

/** One table past the edge of the paper, or one less, changes the pages that are cut there. */
function cutAlike(layout, { cut }) {
  const now = cutPaperSections(layout);
  return now.size === cut.size && [...now].every((section) => cut.has(section));
}

/** Which body paragraph an item of the layout shows. Null for the header and footer. */
function ownerOf(item, outline, nodes) {
  if (item.pageArea) return null;
  const paragraph = itemParagraph(item);
  if (Number.isInteger(paragraph)) return outline.owner.get(id(item.section, paragraph));
  for (const node of itemNodes(item)) {
    const own = nodes.get(nodeId(item.section, node));
    if (own !== undefined) return own;
  }
  return undefined;
}

/**
 * The items of a list that the part lays out again: those on its pages, or of its paragraphs for
 * lists that name no page. Undefined when an item tells neither.
 */
function ownItems(items, { first, last, from, to }, outline, nodes, stale = false) {
  const own = [];
  for (const [index, item] of items.entries()) {
    if (!item || typeof item !== 'object') return undefined;
    const paged = Number.isInteger(item.pageOrdinal);
    if (paged && (item.pageOrdinal < first || item.pageOrdinal > last)) continue;
    const owner = ownerOf(item, outline, nodes);
    // The separator of the notes stands on its page without a name.
    if (owner === undefined && !paged) return undefined;
    // A header, and what hangs in it, belongs to a paragraph on another page.
    // Pages that are still as before the change may show again what is in front of the part by now.
    if (first > 0 && (owner === null || (!(stale && paged) && (owner < from || owner > to))))
      continue;
    if (!paged && (owner < from || owner > to)) continue;
    own.push(index);
  }
  return own;
}

/** Which run of the old items each new one goes to. A page, or a paragraph, is in one run only. */
function sortIntoRuns(items, runs, fresh, oldKey, newKey) {
  const places = new Map();
  for (const [at, run] of runs.entries())
    for (let index = run.start; index < run.end; index++) {
      const key = oldKey(items[index]);
      if (key === undefined || (places.has(key) && places.get(key) !== at)) return null;
      places.set(key, at);
    }
  const parts = runs.map(() => []);
  for (const item of fresh) {
    const at = places.get(newKey(item));
    if (at === undefined) return null;
    parts[at].push(item);
  }
  return parts;
}

const identity = (item) =>
  Number.isInteger(item.paragraph)
    ? id(item.section, item.paragraph)
    : `${item.section}|${itemNodes(item).join()}`;

/**
 * The same for lists that hold one kind of item after the other, each page after page: tables in
 * the text first, for example, and then those on the paper. The part lists them in that order too,
 * so a new item goes with those around it. Null when it stands between two runs.
 */
function sortInOrder(items, runs, fresh, move) {
  const places = new Map();
  for (const [at, run] of runs.entries())
    for (let index = run.start; index < run.end; index++) {
      const key = identity(move(items[index]));
      places.set(key, places.has(key) && places.get(key) !== at ? null : at);
    }
  const found = fresh.map((item) => places.get(identity(item)) ?? null),
    ahead = [...found];
  for (let index = fresh.length - 1, next = runs.length - 1; index >= 0; index--)
    next = ahead[index] ??= next;
  const parts = runs.map(() => []);
  let at = 0;
  for (const [index, item] of fresh.entries()) {
    const own = found[index] ?? (at === ahead[index] ? at : null);
    if (own === null || own < at) return null;
    parts[(at = own)].push(item);
  }
  return parts;
}

function replaceItems(items, own, fresh, move, owners) {
  if (!own.length && !fresh.length) return items.map(move);
  const runs = [];
  for (const index of own) {
    const run = runs.at(-1);
    if (run && run.end === index) run.end++;
    else runs.push({ start: index, end: index + 1 });
  }
  if (!runs.length) {
    // Nothing stood there: in front of what is on a later page.
    const page = fresh[0].pageOrdinal;
    if (page === undefined) return null;
    const at = items.findIndex((item) => pageOf(item) > page);
    runs.push({ start: at < 0 ? items.length : at, end: at < 0 ? items.length : at });
  }
  if (runs.length === 1) {
    const [{ start, end }] = runs;
    return [...items.slice(0, start).map(move), ...fresh, ...items.slice(end).map(move)];
  }
  const parts =
    sortIntoRuns(items, runs, fresh, pageOf, pageOf) ??
    sortIntoRuns(items, runs, fresh, owners.oldKind, owners.freshKind) ??
    sortIntoRuns(items, runs, fresh, owners.old, owners.fresh) ??
    sortInOrder(items, runs, fresh, move);
  if (!parts) return null;
  const result = [];
  let done = 0;
  for (const [at, run] of runs.entries()) {
    for (; done < run.start; done++) result.push(move(items[done]));
    result.push(...parts[at]);
    done = run.end;
  }
  for (; done < items.length; done++) result.push(move(items[done]));
  return result;
}

const pageOf = (item) => item.pageOrdinal;

/** The part of one list on the pages asked for. Items of the empty pages in front are none. */
function freshItems(items, { first, last }, { inside, behindNodes }) {
  return items.filter((item) => {
    if (Number.isInteger(item?.pageOrdinal))
      return item.pageOrdinal >= first && item.pageOrdinal <= last;
    const paragraph = itemParagraph(item ?? {});
    if (Number.isInteger(paragraph)) return inside.has(id(item.section, paragraph));
    return !itemNodes(item ?? {}).some((node) => behindNodes.has(nodeId(item.section, node)));
  });
}

/** Which items of each list the pages of a part take the place of. */
function ownedItems(whole, laid, range, { outline, nodes, stale }) {
  const owned = new Map();
  for (const key of new Set([...Object.keys(whole), ...Object.keys(laid)])) {
    const items = whole[key] ?? [];
    if (key === 'pages' || !Array.isArray(items) || !Array.isArray(laid[key] ?? [])) continue;
    const own = ownItems(items, range, outline, nodes, stale);
    if (!own) return null;
    owned.set(key, own);
  }
  return owned;
}

function compareLists(whole, laid, range, { outline, nodes }, part, report) {
  const owned = new Map();
  for (const key of new Set([...Object.keys(whole), ...Object.keys(laid)])) {
    if (key === 'pages') continue;
    const items = whole[key] ?? [],
      fresh = laid[key] ?? [];
    if (!Array.isArray(items) || !Array.isArray(fresh)) continue;
    const own = ownItems(items, range, outline, nodes);
    if (!own)
      return report(
        `owner:${key}`,
        items.find((item) => ownerOf(item ?? {}, outline, nodes) === undefined),
        {},
      );
    const now = freshItems(fresh, range, part);
    if (now.length !== own.length) {
      const at = own.findIndex((index, place) => !sameValue(items[index], now[place]));
      return report(`count:${key}:${own.length}:${now.length}`, items[own.at(at)], now.at(at));
    }
    for (const [at, index] of own.entries())
      if (!sameValue(items[index], now[at])) return report(`item:${key}`, items[index], now[at]);
    owned.set(key, own);
  }
  return owned;
}

/** The room of all sheets side by side. Those of a narrow section stand in the middle of it. */
const sheetBounds = ({ pages }) => ({
  left: pages.reduce((edge, { paper }) => Math.min(edge, paper.x), Infinity),
  right: pages.reduce((edge, { paper }) => Math.max(edge, paper.x + paper.width), -Infinity),
});

/** Sections of the pages in front of a page, one entry for each page. */
const pageSections = (layout, page) => layout.pages.slice(0, page).map((item) => item.section);

/** Everything of one page of a part, with the places of its lists kept apart. */
function pageItems(layout, page) {
  const items = {};
  for (const [key, list] of Object.entries(layout))
    if (Array.isArray(list) && key !== 'pages') {
      const own = list.filter((item) => item?.pageOrdinal === page);
      if (own.length) items[key] = own;
    }
  return items;
}

/** Lines of the body, of cells, and of text boxes may be listed apart, each page after page. */
function pageKinds(content) {
  let texts = null;
  return (item) => {
    texts ??= new Map(
      content.paragraphs
        .filter((row) => row.drawingText || row.drawingCaption)
        .map((row) => [id(row.section, row.paragraph), row.drawingText ? 'text' : 'caption']),
    );
    const kind = texts.get(id(item.section, item.paragraph));
    return [item.pageOrdinal, kind ?? (item.listNode === undefined ? 'body' : 'cell')].join();
  };
}

/** The paragraph of the body that an item belongs to, in the numbers of the new text. */
function itemOwners(work, { outline, nodes, content: shown = work.content }) {
  const { now, more, content } = work,
    shift = outline === now ? 0 : more;
  return {
    old: (item) => {
      const own = ownerOf(item, outline, nodes);
      return Number.isInteger(own) && own > work.lastTop ? own + shift : own;
    },
    fresh: (item) => ownerOf(item, now, (work.nodes ??= nodeOwners(content, now))),
    oldKind: pageKinds(shown),
    freshKind: pageKinds(content),
  };
}

/** What the new part says of all its pages, where neither the old part nor the whole says so. */
function unknownValue(layout, before, after) {
  return Object.keys({ ...layout, ...after }).find(
    (key) =>
      !Array.isArray(layout[key] ?? after[key]) &&
      !COUNTS.test(key) &&
      key !== 'height' &&
      !sameValue(before[key], after[key]) &&
      !sameValue(layout[key], after[key]),
  );
}

/** Takes the pages between from the part, and the rest from the layout of the text before. */
function joinPages(
  basis,
  { range, open, count, after, before, part, owned, move, owners, report },
) {
  const { layout } = basis,
    result = { ...layout };
  const end = open ? { ...range, last: count - 1 } : range;
  for (const key of new Set([...Object.keys(layout), ...Object.keys(after)])) {
    if (key === 'pages') continue;
    const [items, fresh] = [layout[key], after[key]];
    if (Array.isArray(items ?? fresh)) {
      const next = replaceItems(
        items ?? [],
        owned.get(key) ?? [],
        freshItems(fresh ?? [], end, part),
        move,
        owners,
      );
      if (!next) return report(`order:${key}`);
      if (items || next.length) result[key] = next;
    }
  }
  const { pages } = layout,
    more = count - pages.length;
  if (!open || !more) return result;
  // Pages came in or went at the end of the document. They count on from those in front.
  if (basis.outline.areas.size || pages.some((page) => page.pageArea)) return report('areas');
  const add = pages.at(-1).number - before.pages[pages.length - 1].number || 0;
  result.pages = [
    ...pages.slice(0, Math.min(count, pages.length)),
    ...after.pages
      .slice(pages.length, count)
      .map((page) =>
        Number.isInteger(page.number) ? { ...page, number: page.number + add } : page,
      ),
  ];
  result.height = layout.height + more * (pages.at(-1).paper.y - pages.at(-2).paper.y);
  return result;
}

/** Where the change is, and the pages in front of it that the part may begin with. */
function changedPages({ spans, outline, content }, { from, oldEnd, newEnd, objects, moves }) {
  const touched = [...objects].map((at) =>
    from >= 0 && at >= newEnd ? at - moves.paragraphs : at,
  );
  if (from >= 0) touched.push(Math.min(from, content.paragraphs.length - 1), oldEnd - 1);
  if (from > 0 && oldEnd <= from) touched.push(from - 1);
  const tops = touched.map((index) => {
    const row = content.paragraphs[Math.max(0, index)];
    return outline.owner.get(id(row.section, row.paragraph));
  });
  const firstTop = Math.min(...tops),
    lastTop = Math.max(...tops);
  const firstPage = spans.findIndex((span) => span.last >= firstTop),
    lastPage = spans.findLastIndex((span) => span.first <= lastTop);
  if (firstPage < 0 || lastPage < firstPage) return null;
  const starts = [];
  for (let page = Math.max(0, firstPage - 1); page >= 0 && starts.length < 2; page--)
    if (page === 0 || spans[page].clean) starts.push(page);
  return { lastPage, lastTop, starts };
}

/**
 * What may stand behind a part: nothing, the objects that a part needed before, or one of every
 * kind that the document has. The way that was right the last time comes first.
 */
function* extraOwners(basis, { from, to }) {
  const learned = (basis.learned ?? []).filter((own) => own < from || own > to);
  if (!basis.companion) yield [];
  if (learned.length) yield learned;
  basis.traits ??= traitOwners(basis);
  // Sections usually stand alone. Only then those behind have a say as well.
  let tried = '';
  for (const near of [true, false]) {
    const extra = companions(basis.traits, from, to, near);
    if (!extra?.length || extra.join() === tried) continue;
    tried = extra.join();
    yield [...new Set([...extra, ...learned])].toSorted((a, b) => a - b);
  }
  if (basis.companion) yield [];
}

/** Every paragraph of the body with an object, outside the part. */
function objectOwners(basis, { from, to }) {
  basis.traits ??= traitOwners(basis);
  const owners = new Set();
  for (const { all } of basis.traits.traits.values())
    for (const own of all) if (own < from || own > to) owners.add(own);
  return [...owners].toSorted((a, b) => a - b);
}

/** What the parts of a document need behind them, in the numbers of the new text. */
export function learnedBy({ basis, lastTop, more }) {
  const learned = basis.learned?.map((own) => (own > lastTop ? own + more : own));
  return { companion: basis.companion, learned };
}

/**
 * One look for the few objects that the way of the whole document hangs on, when a part does not
 * come out like it. True when the look is over.
 */
function searchCompanions(work, range) {
  const { basis } = work;
  const search = (work.search ??= { left: objectOwners(basis, range), halves: null });
  const fits = (extra) => Boolean(layoutStretch(work, { ...range, extra }));
  if (!search.halves) {
    const paragraphs = search.left.reduce((sum, own) => sum + basis.traits.size(own), 0);
    if (!paragraphs || paragraphs > 2 * basis.traits.limit || !fits(search.left)) return true;
  } else {
    const half = search.halves.shift();
    if (fits(half)) search.left = half;
    else if (search.halves.length) return false;
    else search.over = true;
  }
  if (search.over || search.left.length <= FEW_COMPANIONS) {
    basis.learned = [...new Set([...(basis.learned ?? []), ...search.left])];
    basis.companion = search.found = true;
    return true;
  }
  const middle = search.left.length >> 1;
  search.halves = [search.left.slice(0, middle), search.left.slice(middle)];
  return false;
}

/** The pages of a part that hold everything they will hold, without those of its companions. */
function filledPages(part, laid, open) {
  const behind = laid.rows.find((row) => part.behind.has(id(row.section, row.paragraph)));
  const count = behind ? behind.pageOrdinal : laid.pages.length;
  return open ? count : count - 2;
}

/**
 * Lays out one stretch of both texts. The old one has to come out as it is in the whole document:
 * then the new one does as well.
 */
function layoutStretch(work, { oldFirst, newFirst, from, newFrom, to, sections, spaced, extra }) {
  const { basis, content, now, more, moves, move, report } = work,
    { layout, spans, outline } = basis,
    finalPage = layout.pages.length - 1,
    open = to === outline.starts.length - 1;
  const inPlace = ({ content: own }) => ({
    ...own,
    sheetBounds: sheetBounds(layout),
    sectionWays: { cutPaper: basis.cut, cutCells: basis.cutCells },
  });
  const behind = (own) => (own > to ? own + more : own);
  const key = [oldFirst, from, to, extra.join()].join('|');
  let old, before;
  if (basis.part?.key === key) ({ old, before } = basis.part);
  else {
    old = partOfContent(basis.content, outline, {
      first: from,
      last: to,
      sections: pageSections(layout, oldFirst),
      natural: !spans[oldFirst].spaced,
      extra,
    });
    if (!old) return report('empty');
    const placed = work.layoutPart(inPlace(old), basis.measure, null);
    if (placed?.state !== 'paginated') return report(`before:${placed?.error}`, placed);
    before = finishPart(old, placed, basis);
  }
  const full = filledPages(old, before, open);
  if (open && full !== layout.pages.length) return report('pages');
  const range = { first: oldFirst, last: open ? finalPage : full - 1, from, to };
  if (range.last < range.first) return report('pages');
  const owned = compareLists(layout, before, range, basis, old, report);
  if (!owned) return null;
  const part = partOfContent(content, now, {
    first: newFrom,
    last: to + more,
    sections,
    natural: !spaced,
    extra: extra.map(behind),
  });
  if (!part) return report('empty');
  const laid = work.layoutPart(inPlace(part), work.measure, moves);
  if (laid?.state !== 'paginated' || laid.limited) return report(`after:${laid?.error}`, laid);
  const after = finishPart(part, laid, basis);
  // The new part may lack an object of the old one, and is then laid out in another way.
  const unknown = unknownValue(layout, before, after);
  if (unknown) return report(`value:${unknown}`);
  const count = filledPages(part, after, open);
  const moved = (page) =>
    Object.fromEntries(
      Object.entries(pageItems(before, page)).map(([name, items]) => [name, items.map(move)]),
    );
  // The pages behind stay when one of them is as it was, down to its last line.
  const sync = (page) => {
    for (let own = page; own < Math.min(count, range.last + 1); own++)
      if (sameValue(moved(own), pageItems(after, own))) return own;
    return -1;
  };
  const shown = Math.min(count, range.last + 1);
  if (
    !sameValue(
      before.pages.slice(newFirst, shown).map(pageStyle),
      after.pages.slice(newFirst, shown).map(pageStyle),
    )
  )
    return report('pages');
  return {
    part,
    after,
    before,
    range,
    open,
    count,
    sync,
    next: {
      key: [newFirst, newFrom, to + more, extra.map(behind).join()].join('|'),
      old: part,
      before: after,
    },
  };
}
// Numbers go on from the pages in front, which the part leaves empty.
const pageStyle = (page) => ({ ...page, number: undefined });

/**
 * The pages of `content`, taken over from the layout of the text before it where they stay the
 * same. Null when the document has to be laid out whole. When the lines behind the change move
 * from page to page, `rest` lays out those pages step by step, and until then they are as before.
 */
export function relayoutPages(
  basis,
  content,
  measure,
  layoutPart,
  { report = () => null, search = false } = {},
) {
  const { layout } = basis;
  if (layout?.state !== 'paginated' || layout.limited || layout.memoPane) return report('layout');
  if (!Array.isArray(layout.pages) || layout.pages.length < 4) return report('short');
  if (!prepareBasis(basis) || !basis.spans) return report('outline');
  const { outline, spans } = basis;
  if (outline.starts.length < 4) return report('short');
  let field = '';
  const change = compareContents(basis.content, content, (name) => (field = name));
  if (!change) return report(`content:${field}`);
  const now = bodyOutline(content);
  if (!now) return report('outline');
  const { from, objects, moves } = change;
  if (from < 0 && !objects.size) return { unchanged: true };
  const pages = changedPages(basis, change);
  if (!pages) return report('page');
  const work = {
    basis,
    content,
    measure,
    layoutPart,
    report,
    now,
    moves,
    move: moveNumbers(moves, change.replaced),
    more: now.starts.length - outline.starts.length,
    lastPage: pages.lastPage,
    lastTop: pages.lastTop,
  };
  const finalPage = layout.pages.length - 1,
    last = Math.min(pages.lastPage + 4, finalPage);
  const rangeAt = (first) => {
    const top = first ? spans[first].before + 1 : 0;
    return {
      oldFirst: first,
      newFirst: first,
      from: top,
      newFrom: top,
      to: last === finalPage ? outline.starts.length - 1 : spans[last].last,
      sections: pageSections(layout, first),
      spaced: spans[first].spaced,
    };
  };
  const attempt = (first, extra) => {
    const stretch = layoutStretch(work, { ...rangeAt(first), extra });
    if (!stretch) return null;
    const { part, after, before, open, count, next } = stretch;
    const same = open ? -1 : stretch.sync(pages.lastPage + 1);
    const range = { ...stretch.range, last: open ? finalPage : same < 0 ? count - 1 : same };
    if (range.last < pages.lastPage) return report('flow');
    const owned = ownedItems(layout, after, range, basis);
    const joined =
      owned &&
      joinPages(basis, {
        range,
        open,
        count,
        after,
        before,
        part,
        owned,
        move: work.move,
        owners: itemOwners(work, basis),
        report,
      });
    if (!joined) return report('join');
    if (!cutAlike(joined, basis)) return report('cut');
    const rest =
      open || same >= 0 ? null : { ...work, layout: joined, seam: count, search: undefined };
    basis.companion = extra.length > 0;
    return { layout: joined, moves, ...learnedBy(work), part: next, rest };
  };
  for (const first of pages.starts) {
    if (last - first > MAX_PAGES) return report('far');
    for (const extra of extraOwners(basis, rangeAt(first))) {
      const result = attempt(first, extra);
      if (result) return result;
    }
  }
  if (!search) return null;
  const [first] = pages.starts;
  while (!searchCompanions(work, rangeAt(first)));
  return work.search.found ? attempt(first, basis.learned) : null;
}

/** Lays out some more pages of `rest`. True when all are done, and null when that is not possible. */
export function continuePages(rest) {
  const { basis, now, more, content, seam, report } = rest,
    { spans, outline } = basis,
    finalPage = basis.layout.pages.length - 1;
  const near = { ...rest.layout, pages: rest.layout.pages.slice(0, seam) };
  near.rows = rest.layout.rows.filter(
    (row) => row.pageOrdinal < seam && row.pageOrdinal >= seam - BACK_PAGES - 1,
  );
  const placed = pageSpans(near, now);
  if (!placed) return report('outline');
  const begins = (page) => page === 0 || placed[page].first > placed[page - 1].last;
  let newFirst = seam - 1;
  while (newFirst > seam - BACK_PAGES && !begins(newFirst)) newFirst--;
  if (!begins(newFirst)) return report('start');
  const newFrom = newFirst ? placed[newFirst - 1].last + 1 : 0;
  // The same paragraphs may have stood some pages further on, or in front.
  let oldFirst = finalPage;
  while (oldFirst > 0 && !(spans[oldFirst].clean && spans[oldFirst].before + 1 <= newFrom - more))
    oldFirst--;
  const last = Math.min(oldFirst + (seam - newFirst) + STEP_PAGES, finalPage);
  if (last - oldFirst > MAX_PAGES) return report('far');
  const place = {
    oldFirst,
    newFirst,
    from: oldFirst ? spans[oldFirst].before + 1 : 0,
    newFrom,
    to: last === finalPage ? outline.starts.length - 1 : spans[last].last,
    sections: pageSections(near, newFirst),
    spaced: placed[newFirst].spaced,
  };
  let stretch = null;
  if (!rest.search || rest.search.found)
    for (const extra of extraOwners(basis, place)) {
      stretch = layoutStretch(rest, { ...place, extra });
      if (!stretch) continue;
      basis.companion = extra.length > 0;
      if (extra.length <= FEW_COMPANIONS || rest.search) break;
      // Most of them are of no use, and the next parts are laid out sooner without those.
      const middle = extra.length >> 1;
      rest.search = { left: extra, halves: [extra.slice(0, middle), extra.slice(middle)] };
      return false;
    }
  if (!stretch) {
    if (rest.search?.found) return report('search');
    return searchCompanions(rest, place) && !rest.search.found ? null : false;
  }
  rest.search = undefined;
  const { part, after, before, open, count } = stretch;
  const same = open ? -1 : stretch.sync(seam);
  rest.nodes ??= nodeOwners(content, now);
  const range = {
    first: newFirst,
    last: open ? Math.max(finalPage, rest.layout.pages.length - 1) : same < 0 ? count - 1 : same,
    from: newFrom,
    to: stretch.range.to + more,
  };
  if (range.last < seam) return report('flow');
  const whole = { layout: rest.layout, outline: now, nodes: rest.nodes, stale: true };
  const owned = ownedItems(rest.layout, after, range, whole);
  const joined =
    owned &&
    joinPages(whole, {
      range,
      open,
      count,
      after,
      before,
      part,
      owned,
      move: (item) => item,
      owners: itemOwners(rest, whole),
      report,
    });
  if (!joined) return report('join');
  if (!cutAlike(joined, basis)) return report('cut');
  Object.assign(rest, { layout: joined, seam: range.last + 1 });
  return open || same >= 0;
}
