import { hwp5NumberFormat } from './number-format.mjs';

const HIDE_FIRST = 4;
const character = (unit) => (unit ? String.fromCharCode(unit) : '');

/**
 * The master pages of an HWP file, in the form of `readMasterPages`. The engine names the side of
 * each one. A trailing list targets the last page or a page within the section.
 */
export function readHwp5MasterPages(editor) {
  const masters = new Map(),
    sections = [];
  let odd = null,
    even = null;
  for (let section = 0; section < editor.sectionCount(); section++) {
    const report = editor.masterPages(section);
    const extras = [];
    for (const [page, { side, empty, numbers }] of (report?.pages ?? []).entries()) {
      const trailing =
        page === report.pages.length - 1 && (report.last_page ?? report.numbered_page);
      if (side === 'other' && !trailing) continue;
      const key = `${section}:${page}`;
      masters.set(key, {
        key,
        section,
        page,
        front: false,
        empty,
        numbers: numbers.map(({ total, format, symbol, prefix, suffix }) => ({
          kind: total ? 'TOTAL_PAGE' : 'PAGE',
          type: hwp5NumberFormat(format) ?? 'DIGIT',
          symbol: character(symbol),
          prefix: character(prefix),
          suffix: character(suffix),
        })),
      });
      if (trailing) {
        extras.push({ key, page: report.numbered_page?.page_number ?? 'last', overlaps: false });
        continue;
      }
      if (side !== 'even') odd = key;
      if (side !== 'odd') even = key;
    }
    sections.push({ hideFirst: Boolean(report?.flags & HIDE_FIRST), odd, even, extras });
  }
  return { sections, masters };
}
