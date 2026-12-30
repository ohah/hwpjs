import { paragraphCharacterRange } from './projection-measure-memo.mjs';
import { formatNumber } from './number-format.mjs';
import { placePageNumberGlyph, spacesPageNumbers } from './page-number-glyphs.mjs';
import {
  bindHwpxPageControls,
  hwpxPageNumberPositions,
  hwpxPageControlOwners,
  startsOnParity,
} from './hwpx-page-controls.mjs';
import { hwpUnitPixels } from './hwp-units.mjs';

const positions = [
  'NONE',
  'TOP_LEFT',
  'TOP_CENTER',
  'TOP_RIGHT',
  'BOTTOM_LEFT',
  'BOTTOM_CENTER',
  'BOTTOM_RIGHT',
  'OUTSIDE_TOP',
  'OUTSIDE_BOTTOM',
  'INSIDE_TOP',
  'INSIDE_BOTTOM',
];

// An empty HWPX paragraph may retain several zero-length control runs.
// Use the same terminal style as text lookup, with one control unit for
// language selection. The editable paragraph must stay empty.
function pageNumberControlStyle(owner) {
  if (owner.text !== '' || !Array.isArray(owner.characterRanges)) return owner;
  const range = paragraphCharacterRange(owner, 0);
  if (
    !range ||
    range.start !== 0 ||
    range.end !== 0 ||
    !Number.isInteger(range.charShapeId) ||
    range.charShapeId < 0 ||
    range.charShapeId > 0xffffffff
  )
    return owner;
  return {
    section: owner.section,
    paragraph: owner.paragraph,
    text: '\ufffc',
    characterRanges: [{ start: 0, end: 1, charShapeId: range.charShapeId }],
  };
}

/** Bind source declarations to the completed physical scene, including otherwise empty pages. */
export function attachHwpxPageNumbers(content, layout, measure, { documentOutput = false } = {}) {
  const source = content.hwpxPageNumberSource;
  if (source === null) return { ...layout, pageNumberSourceUnavailable: true };
  if (!source) return layout;
  const fail = (error) => ({ ...layout, pageNumberError: error });
  if (source.error) return fail(source.error);
  if (
    !source.sections.some(
      (section) =>
        section.position ||
        section.controls.length ||
        section.startPage ||
        section.hideFirst ||
        section.parity !== 'BOTH',
    ) &&
    !layout.pageAreaDeclarationPages?.length
  )
    return layout;
  if (content.window || content.limited || layout.state !== 'paginated' || layout.limited)
    return fail('IncompleteHwpxPageNumberScene');
  const sections = new Map(source.sections.map((row) => [row.section, row]));
  // Match the first paper used by sectionPageSettings. A later copy in a
  // table cell must not replace the header and footer margins of the body.
  const settings = new Map();
  for (const row of content.pageSettings) {
    if (!settings.has(row.section_ordinal)) settings.set(row.section_ordinal, row);
  }
  const ownerFor = hwpxPageControlOwners(content);
  const controlsByPage = bindHwpxPageControls(source.sections, ownerFor, layout);
  if (!controlsByPage) return fail('AmbiguousHwpxPageControlPage');
  let active = null,
    activeOwner,
    positionsByPage,
    position = 0;
  let counter = source.initialPage,
    previousSection;
  const pages = [],
    glyphs = [],
    seenSections = new Set();
  const onlySection = sections.size === 1 ? source.sections[0].section : undefined;
  for (const [ordinal, paperPage] of layout.pages.entries()) {
    const section = paperPage.section ?? onlySection;
    const declaration = sections.get(section);
    const margin = settings.get(section)?.margin;
    if (!declaration || !margin || paperPage.ordinal !== ordinal)
      return fail('MissingHwpxPageNumberSection');
    const first = section !== previousSection;
    if (first) {
      if (seenSections.has(section)) return fail('DisorderedHwpxPageNumberSections');
      seenSections.add(section);
      previousSection = section;
      if (declaration.startPage) counter = declaration.startPage;
      positionsByPage = hwpxPageNumberPositions(declaration, ownerFor, layout);
    }
    const declared = positionsByPage.get(ordinal) ?? (first ? positionsByPage.get(null) : null);
    if (declared) {
      active = declared;
      position = positions.indexOf(active.position);
      activeOwner = ownerFor(section, active);
      if (position < 0 || !activeOwner) return fail('UnsupportedHwpxPageNumberPosition');
      if (source.charShapeId === null) activeOwner = pageNumberControlStyle(activeOwner);
    }
    const { restart, hide, hideHeader, hideFooter } = controlsByPage.get(ordinal) ?? {};
    if (restart !== undefined) counter = restart;
    if (counter > 0xffffffff) return fail('HwpxPageNumberOverflow');
    // A number that has to skip one first would leave an empty page behind.
    if (first && !startsOnParity(declaration.parity, counter))
      return fail('UnsupportedHwpxSectionPageParity');
    const hidden = Boolean(hide || (first && declaration.hideFirst));
    const page = {
      ...paperPage,
      section,
      number: counter++,
      hidePageNumber: hidden,
      ...(hideHeader ? { hideHeader: true } : {}),
      ...(hideFooter ? { hideFooter: true } : {}),
    };
    pages.push(page);
    if (!position || hidden) continue;
    const formatted = formatNumber(page.number, active.format);
    if (formatted === null) return fail('UnsupportedHwpxPageNumberFormatRange');
    const text = active.sideChar ? `${active.sideChar} ${formatted} ${active.sideChar}` : formatted;
    const styleOwner =
      source.charShapeId === null
        ? activeOwner
        : {
            section: activeOwner.section,
            paragraph: activeOwner.paragraph,
            text,
            characterRanges: [{ start: 0, end: text.length, charShapeId: source.charShapeId }],
          };
    const { x, width } = page.page;
    const header = {
      x,
      width,
      y: page.paper.y + hwpUnitPixels(margin.top),
      height: hwpUnitPixels(margin.header),
    };
    const footer = {
      x,
      width,
      y: page.paper.y + page.paper.height - hwpUnitPixels(margin.bottom + margin.footer),
      height: hwpUnitPixels(margin.footer),
    };
    // Stored previews include leading below the number. Mac Viewer prints it
    // against the footer edge when the page supplies a bottom-center area.
    const printedCenter =
      documentOutput && active.position === 'BOTTOM_CENTER' && footer.height > 0;
    const result = placePageNumberGlyph(
      { ...page, header, footer },
      position,
      text,
      styleOwner,
      0,
      measure,
      { spaced: !printedCenter && spacesPageNumbers(source.applicationMajor) },
    );
    if (result.state !== 'placed') return fail(result.error);
    glyphs.push({ ...result.glyph, styleOwner });
  }
  if (seenSections.size !== sections.size) return fail('MissingHwpxPageNumberSection');
  return { ...layout, pages, pageNumberGlyphs: glyphs };
}
