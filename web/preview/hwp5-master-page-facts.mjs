import { hwp5NumberFormat } from './number-format.mjs';

const HIDE_FIRST = 4;
const character = (unit) => (unit ? String.fromCharCode(unit) : '');

/**
 * The master pages of an HWP file, in the form of `readMasterPages`. The engine names the side of
 * each one. Only the recognized trailing list has a known last-page placement.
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
      const last = report.last_page != null && page === report.pages.length - 1;
      if (side === 'other' && !last) continue;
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
      if (last) {
        extras.push({ key, page: 'last', overlaps: false });
        continue;
      }
      if (side !== 'even') odd = key;
      if (side !== 'odd') even = key;
    }
    sections.push({ hideFirst: Boolean(report?.flags & HIDE_FIRST), odd, even, extras });
  }
  return { sections, masters };
}
