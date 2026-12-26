import { formatNumber } from './number-format.mjs';
import { partText, readPackageParts, textPart, writePackageParts } from './package-parts.mjs';

const MANIFEST = 'Contents/content.hpf';
const REGULAR = ['BOTH', 'EVEN', 'ODD'];
const attribute = (tag, name) => new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1];
const truthy = (value) => value === '1' || value === 'true';
const items = (manifest) => manifest.match(/<opf:item\b[^>]*>/g) ?? [];

/** The parts of the sections in the order of the document. */
function sectionParts(manifest) {
  const byId = new Map(
    items(manifest).map((tag) => [attribute(tag, 'id'), attribute(tag, 'href')]),
  );
  return (manifest.match(/<opf:itemref\b[^>]*>/g) ?? [])
    .map((tag) => byId.get(attribute(tag, 'idref')))
    .filter((href) => /(^|\/)section\d+\.xml$/.test(href ?? ''));
}

const numbers =
  /<hp:ctrl>\s*<hp:autoNum\b[^>]*numType="(PAGE|TOTAL_PAGE)"[^>]*(?:\/>|>.*?<\/hp:autoNum>)\s*<\/hp:ctrl>/gs;

/** Numbers of the page stand for themselves in the document, so that one serves many pages. */
const MARK = 0xe100,
  marks = /[\ue100-\ue1ff]+/g;
function numberOf(whole, kind) {
  const format = /<hp:autoNumFormat\b[^>]*>/.exec(whole)?.[0] ?? '',
    side = (name) => attribute(format, name) ?? '';
  return {
    kind,
    type: attribute(format, 'type') ?? 'DIGIT',
    symbol: side('userChar'),
    prefix: side('prefixChar'),
    suffix: side('suffixChar'),
  };
}
/** The texts of the numbers of a master page on one page. */
export const masterPageNumbers = (master, { number, total }) =>
  master.numbers.map(
    ({ kind, type, symbol, prefix, suffix }) =>
      `${prefix}${formatNumber(kind === 'PAGE' ? number : total, type, symbol) ?? ''}${suffix}`,
  );

/** `value` with the texts in place of their marks. */
export function withPageNumbers(value, texts) {
  if (typeof value === 'string')
    return value.replace(marks, (run) => texts[run.charCodeAt(0) - MARK] ?? '');
  if (!value || typeof value !== 'object' || ArrayBuffer.isView(value)) return value;
  if (Array.isArray(value)) return value.map((item) => withPageNumbers(item, texts));
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [name, withPageNumbers(item, texts)]),
  );
}

/**
 * The master pages of an HWPX package. A section keeps those of the section before it for the
 * sides it does not set: `{ sections: [{ hideFirst, odd, even, extras }], masters }`, where a
 * side names a master and `masters` tells what each one holds.
 */
export async function readMasterPages(bytes) {
  const parts = readPackageParts(bytes);
  const none = { parts, sections: [], masters: new Map() };
  if (![...parts.keys()].some((name) => /masterpage/i.test(name))) return none;
  const manifest = await partText(parts.get(MANIFEST));
  const sources = new Map();
  for (const tag of items(manifest)) {
    const href = attribute(tag, 'href');
    if (!/(^|\/)masterpage\d+\.xml$/i.test(href ?? '') || !parts.has(href)) continue;
    const text = await partText(parts.get(href)),
      root = /<masterPage\b[^>]*>/.exec(text)?.[0];
    if (root) sources.set(attribute(root, 'id'), { href, text, root });
  }
  if (!sources.size) return none;
  const masters = new Map(),
    sections = [];
  let odd = null,
    even = null;
  for (const href of sectionParts(manifest)) {
    const text = await partText(parts.get(href)),
      settings = /<hp:secPr\b.*?<\/hp:secPr>/s.exec(text)?.[0] ?? '',
      visibility = /<hp:visibility\b[^>]*>/.exec(settings)?.[0] ?? '',
      paper = /<hp:pagePr\b.*?<\/hp:pagePr>/s.exec(settings)?.[0] ?? '';
    // The same page on paper of another size is another picture.
    const master = (source) => {
      const key = `${attribute(source.root, 'id')} ${paper}`;
      if (!masters.has(key))
        masters.set(key, {
          key,
          id: attribute(source.root, 'id'),
          href: source.href,
          source: source.text,
          settings,
          front: truthy(attribute(source.root, 'pageFront')),
          empty:
            !/<hp:(?:t>[^<]|ctrl|tbl|pic|rect|line|ellipse|arc|polygon|curve|container|equation|ole|chart|textart|connectLine|video)/.test(
              source.text,
            ),
          numbers: [...source.text.matchAll(numbers)].map(([whole, kind]) => numberOf(whole, kind)),
        });
      return { key, root: source.root };
    };
    const own = (settings.match(/<hp:masterPage\b[^>]*>/g) ?? [])
      .map((tag) => sources.get(attribute(tag, 'idRef')))
      .filter(Boolean)
      .map(master);
    const type = (row) => attribute(row.root, 'type') ?? 'BOTH';
    for (const kind of REGULAR)
      for (const row of own.filter((candidate) => type(candidate) === kind)) {
        if (kind !== 'EVEN') odd = row.key;
        if (kind !== 'ODD') even = row.key;
      }
    // A side of the section before it lies on the paper of this section.
    const inherited = (key) =>
      key &&
      master(
        [...sources.values()].find(({ root }) => attribute(root, 'id') === masters.get(key).id),
      ).key;
    odd = inherited(odd);
    even = inherited(even);
    sections.push({
      hideFirst: truthy(attribute(visibility, 'hideFirstMasterPage')),
      odd,
      even,
      extras: own
        .filter((row) => ['LAST_PAGE', 'OPTIONAL_PAGE'].includes(type(row)))
        .map((row) => ({
          key: row.key,
          page: type(row) === 'LAST_PAGE' ? 'last' : Number(attribute(row.root, 'pageNumber')),
          overlaps: truthy(attribute(row.root, 'pageDuplicate')),
        })),
    });
  }
  return { parts, manifest, sections, masters };
}

/** What the reader of the pages needs to choose from. */
export const masterPageFacts = ({ sections, masters }) => ({
  sections,
  masters: [...masters.values()].map(({ key, front, empty, numbers: kinds }) => ({
    key,
    front,
    empty,
    numbered: kinds.some(({ kind }) => kind === 'PAGE'),
    counted: kinds.some(({ kind }) => kind === 'TOTAL_PAGE'),
  })),
});

/** The places that the settings of a section and its columns take in the text. */
const SETTINGS_UNITS = 16;
const pieces = new RegExp(
  `<hp:p\\b[^>]*>|</hp:p>|<hp:linesegarray>.*?</hp:linesegarray>|${numbers.source}`,
  'gs',
);
const ONE_COLUMN =
  '<hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl>';

/** A document whose only section is the master page, on the page of the section that shows it. */
function masterPageDocument({ manifest, masters }, key, lengths) {
  const master = masters.get(key);
  if (!master) throw Error('UnknownMasterPage');
  const spaces = master.source.match(/\sxmlns:[\w-]+="[^"]*"/g) ?? [];
  let index = 0,
    begun = false;
  const open = [];
  const settings = master.settings
    .replace(/<hp:masterPage\b[^>]*(?:\/>|>\s*<\/hp:masterPage>)/g, '')
    .replace(/masterPageCnt="\d+"/, 'masterPageCnt="0"');
  const paragraphs = /<hp:subList\b[^>]*>(.*)<\/hp:subList>\s*<\/masterPage>/s
    .exec(master.source)[1]
    .replace(pieces, (piece) => {
      if (piece.startsWith('<hp:p')) {
        open.push({ first: !begun, numbered: false });
        if (begun) return piece;
        begun = true;
        return `${piece}<hp:run charPrIDRef="0">${settings}${ONE_COLUMN}</hp:run>`;
      }
      if (piece === '</hp:p>') return open.pop() && piece;
      const own = open.at(-1);
      if (piece.startsWith('<hp:ctrl')) {
        own.numbered = true;
        return `<hp:t>${String.fromCharCode(MARK + index).repeat(lengths[index++])}</hp:t>`;
      }
      // The lines keep their places as long as the text in front of them does.
      const single = piece.split('<hp:lineseg ').length <= 2;
      if (single) return piece;
      if (own.numbered) return '';
      return own.first
        ? piece.replace(/ textpos="(\d+)"/g, (whole, at) =>
            Number(at) ? ` textpos="${Number(at) + SETTINGS_UNITS}"` : whole,
          )
        : piece;
    });
  const section = `<?xml version="1.0" encoding="UTF-8" standalone="yes" ?><hs:sec${[...new Set(spaces)].join('')}>${paragraphs}</hs:sec>`;
  const [first, ...later] = sectionParts(manifest);
  const used = new Set(
    [...section.matchAll(/(?:binaryItemIDRef|chartIDRef)="([^"]*)"/g)].map(([, id]) => id),
  );
  return { first, section, dropped: new Set(later), used };
}

/**
 * The package of a master page whose numbers have `lengths`. Pictures that only other parts show
 * are left out.
 */
export async function masterPagePackage(source, key, lengths) {
  const { parts, manifest } = source;
  const { first, section, dropped, used } = masterPageDocument(source, key, lengths);
  const header = [...parts.keys()].find((name) => /(^|\/)header\.xml$/.test(name));
  for (const [, id] of (await partText(parts.get(header))).matchAll(/binaryItemIDRef="([^"]*)"/g))
    used.add(id);
  const gone = new Set();
  const kept = manifest
    .replace(/<opf:item\b[^>]*>/g, (tag) => {
      const href = attribute(tag, 'href') ?? '',
        id = attribute(tag, 'id');
      const unused = /(^|\/)BinData\//.test(href) && !used.has(id);
      if (!unused && !dropped.has(href) && !/(^|\/)masterpage\d+\.xml$/i.test(href)) return tag;
      gone.add(id);
      dropped.add(href);
      return '';
    })
    .replace(/<opf:itemref\b[^>]*>/g, (tag) => (gone.has(attribute(tag, 'idref')) ? '' : tag));
  return writePackageParts(
    [...parts.values()].flatMap((part) => {
      if (dropped.has(part.name) || part.name.startsWith('Preview/')) return [];
      if (part.name === MANIFEST) return [textPart(MANIFEST, kept)];
      return [part.name === first ? textPart(first, section) : part];
    }),
  );
}
