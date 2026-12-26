import { bindHwpxPageControls, hwpxPageControlOwners } from './hwpx-page-controls.mjs';

const hidesMaster = (control) => control.kind === 'hide' && control.hideMasterPage === true;

/** The pages on which a control hides the master page. */
function hiddenPages(content, layout) {
  const sections = content.hwpxPageNumberSource?.sections?.filter((section) =>
    section.controls.some(hidesMaster),
  );
  if (!sections?.length) return new Map();
  return bindHwpxPageControls(sections, hwpxPageControlOwners(content), layout, hidesMaster);
}

/**
 * The master pages of every page of a laid out document, as `[{ page, keys, number }]`. The page of
 * a last or a chosen page takes the place of the usual one unless it is to lie over it.
 */
export function placeMasterPages(facts, content, layout) {
  const pages = layout.pages ?? [];
  if (!facts?.masters.length || layout.state !== 'paginated' || layout.masterPagesInRows) return [];
  const hidden = hiddenPages(content, layout) ?? new Map();
  const empty = new Set(facts.masters.filter((row) => row.empty).map((row) => row.key));
  const own = (page) => page?.section ?? content.pageSettings?.[0]?.section_ordinal ?? 0;
  const placed = [];
  let index = 0;
  for (const [at, page] of pages.entries()) {
    index = at && own(pages[at - 1]) === own(page) ? index + 1 : 0;
    const section = facts.sections[own(page)];
    if (!section || hidden.has(at) || page.hideMasterPage || (section.hideFirst && index === 0))
      continue;
    const last = own(pages[at + 1]) !== own(page) || at === pages.length - 1,
      number = page.number ?? at + 1,
      extras = section.extras.filter((row) =>
        row.page === 'last' ? last : row.page === index + 1,
      );
    const keys = [
      ...(extras.some((row) => !row.overlaps) ? [] : [number % 2 ? section.odd : section.even]),
      ...extras.map((row) => row.key),
    ].filter((key) => key && !empty.has(key));
    if (keys.length) placed.push({ page, keys, number });
  }
  return placed;
}
