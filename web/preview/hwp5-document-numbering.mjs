import { validateHwp5DocumentProperties } from '../../js/hwp5-document-properties.mjs';
import { storedAutomaticNumberText } from './automatic-number-text.mjs';
import { structuralAnchorUnits } from './structural-anchor-units.mjs';
import { hwp5NumberingObjectUnits } from './hwp5-numbering-object-units.mjs';
import { validateHwp5PageControlSources } from '../../js/hwp5-page-control-sources.mjs';
import { hwp5MasterPageProfiles } from './hwp5-master-page-policy.mjs';
import { hwp5FirstPageHiding, hwp5SectionDisplayFlags } from './hwp5-section-display-flags.mjs';

export function attachHwp5DocumentProperties(editor, content) {
  content.documentPropertySource = null;
  content.documentPropertySourceError = null;
  if (
    !editor ||
    !(
      content.pageAreaSources?.length ||
      content.pageControlSources?.length ||
      content.masterPageSources?.length
    )
  )
    return content;
  try {
    content.documentPropertySource = validateHwp5DocumentProperties(editor.documentProperties());
  } catch (error) {
    content.documentPropertySourceError = error.message;
  }
  return content;
}

/** First and only section: zero section start continues the explicit document start. */
export function hwp5EffectivePageNumberSource(content) {
  if (content.documentPropertySourceError || !content.documentPropertySource)
    throw new Error('MissingHwp5DocumentProperties');
  const document = validateHwp5DocumentProperties(content.documentPropertySource),
    sections = content.sectionSources;
  if (document.section_count !== 1 || sections?.length !== 1 || sections[0].section !== 0)
    throw new Error('UnsupportedHwp5SectionNumbering');
  if (document.extra_bytes !== 0 || document.extra_nonzero)
    throw new Error('UnsupportedHwp5DocumentPropertiesExtension');
  const section = sections[0];
  if (
    !hwp5SectionDisplayFlags(section, content).supported ||
    !Number.isInteger(section.page_start) ||
    section.page_start < 0 ||
    section.page_start > 65535
  )
    throw new Error('UnsupportedHwp5SectionNumbering');
  const start = section.page_start === 0 ? document.page_start : section.page_start;
  if (start < 1) throw new Error('MissingEffectivePageNumber');
  const controls = validateHwp5PageControlSources(content.pageControlSources ?? []);
  if (content.pageControlSourceErrors?.length) throw new Error('IncompleteHwp5PageNumberControls');
  const body = bodyPageControls(content, controls);
  return {
    supported: true,
    start_page: start,
    hide_first_header: Boolean(section.flags & 1),
    hide_first_footer: Boolean(section.flags & 2),
    ...(body.length ? { page_controls: body } : {}),
  };
}

export function hwp5EffectiveSectionPageNumberSource(content) {
  if (content.documentPropertySourceError || !content.documentPropertySource)
    throw new Error('MissingHwp5DocumentProperties');
  const document = validateHwp5DocumentProperties(content.documentPropertySource);
  if (document.extra_bytes !== 0 || document.extra_nonzero)
    throw new Error('UnsupportedHwp5DocumentPropertiesExtension');
  const sections = content.sectionSources;
  if (!Array.isArray(sections) || !sections.length || sections.length !== document.section_count)
    throw new Error('UnsupportedHwp5SectionNumbering');
  if (content.pageControlSourceErrors?.length) throw new Error('IncompleteHwp5PageNumberControls');
  const controls = content.pageControlSources ?? [];
  if (
    !Array.isArray(controls) ||
    controls.some(
      (c) => !Number.isInteger(c?.section) || c.section < 0 || c.section >= sections.length,
    )
  )
    throw new Error('UnsupportedHwp5SectionNumbering');
  const starts = sections.map((section, index) => {
    if (
      section.section !== index ||
      !Number.isInteger(section.page_start) ||
      section.page_start < 0 ||
      section.page_start > 0xffff
    )
      throw new Error('UnsupportedHwp5SectionNumbering');
    if (!hwp5SectionDisplayFlags(section, content).supported) {
      hwp5MasterPageProfiles(
        section,
        (content.masterPageSources ?? []).filter((row) => row.section === index),
      );
      if (!hwp5SectionDisplayFlags(section, content, true).supported)
        throw new Error('UnsupportedHwp5SectionNumbering');
    }
    validateHwp5PageControlSources(controls.filter((c) => c.section === index));
    const hidden = hwp5FirstPageHiding(section);
    return { section: index, start: section.page_start, ...(hidden && { hidden }) };
  });
  const start = starts[0].start || document.page_start;
  if (start < 1) throw new Error('MissingEffectivePageNumber');
  return {
    supported: true,
    start_page: start,
    section_starts: starts,
    page_controls: bodyPageControls(content, controls),
    hide_first_header: false,
    hide_first_footer: false,
  };
}

/** Equations, combined and annotated characters stand in the line as letters do. */
function letterUnits(paragraph) {
  return new Set(
    [paragraph.equations, paragraph.compositions, paragraph.dutmal].flatMap((rows) =>
      (rows ?? []).map((row) => row.unit),
    ),
  );
}

function validateControlAnchors(content, controls) {
  for (const flow of content.currentParagraphFlows ?? []) {
    if (flow.host !== 'body') continue;
    const paragraph = content.paragraphs.find(
      (row) => row.section === flow.section && row.paragraph === flow.paragraph,
    );
    if (!paragraph || paragraph.clipped) throw new Error('IncompleteHwp5PageNumberControls');
    const declarations = structuralAnchorUnits(paragraph);
    // Title and index marks occupy text units of their own.
    for (const { unit } of [...(paragraph.titleMarks ?? []), ...(paragraph.indexMarks ?? [])]) {
      if (!Number.isInteger(unit) || paragraph.text[unit] !== '\ufffc' || declarations.has(unit))
        throw new Error('AmbiguousHwp5MarkAnchor');
      declarations.add(unit);
    }
    const objects = hwp5NumberingObjectUnits(content, paragraph);
    if ([...objects].some((unit) => declarations.has(unit)))
      throw new Error('AmbiguousHwp5NumberingObjectAnchor');
    const numberUnits = new Map(),
      letters = letterUnits(paragraph);
    for (const number of paragraph.automaticNumbers ?? []) {
      const unit = number.unit;
      // The reference of a note is the note itself.
      if (number.kind === 'hwp5-note-reference' && objects.has(unit)) continue;
      if (
        !Number.isInteger(unit) ||
        paragraph.text[unit] !== '\ufffc' ||
        declarations.has(unit) ||
        objects.has(unit) ||
        numberUnits.has(unit)
      )
        throw new Error('AmbiguousHwp5AutomaticNumberAnchor');
      numberUnits.set(unit, storedAutomaticNumberText(number.source));
    }
    const pageUnits = new Set();
    for (const control of controls.filter(
      (row) => row.section === paragraph.section && row.paragraph === paragraph.paragraph,
    )) {
      if (
        !Number.isInteger(control.unit) ||
        paragraph.text[control.unit] !== '\ufffc' ||
        declarations.has(control.unit) ||
        objects.has(control.unit) ||
        numberUnits.has(control.unit) ||
        pageUnits.has(control.unit)
      )
        throw new Error('AmbiguousHwp5PageNumberAnchor');
      pageUnits.add(control.unit);
    }
    for (let unit = 0; unit < paragraph.text.length; unit++)
      if (
        paragraph.text[unit] === '\ufffc' &&
        !declarations.has(unit) &&
        !objects.has(unit) &&
        !letters.has(unit) &&
        numberUnits.get(unit) == null &&
        !pageUnits.has(unit)
      )
        throw new Error('UnsupportedHwp5PageNumberControls');
  }
}

/** A position marker alongside an inline PAGE belongs to the repeated
 * footer. It has no body page of its own at which to start a second number. */
function bodyPageControls(content, controls) {
  validateControlAnchors(content, controls);
  return controls.filter((control) => {
    if (control.kind !== 'position') return true;
    const owns = (row) => row.section === control.section && row.paragraph === control.paragraph;
    const flows = (content.currentParagraphFlows ?? []).filter(owns);
    if (!flows.some((row) => row.host === 'footer')) return true;
    const flow = flows[0],
      owners = content.paragraphs.filter(owns),
      paragraph = owners[0],
      numbers = paragraph?.automaticNumbers,
      number = numbers?.[0],
      source = number?.hwp5Source,
      areas = (content.pageAreaSources ?? []).filter(
        (area) =>
          area.section === control.section &&
          area.kind === 'footer' &&
          area.owner_node === flow.parent_node &&
          area.list_node === flow.list_node,
      );
    if (
      flows.length !== 1 ||
      flow.generated ||
      !Number.isInteger(flow.parent_node) ||
      !Number.isInteger(flow.list_node) ||
      areas.length !== 1 ||
      areas[0].paragraph_count !== 1 ||
      areas[0].control_attributes !== 0 ||
      owners.length !== 1 ||
      paragraph.clipped ||
      paragraph.text !== '\ufffc\ufffc' ||
      paragraph.pageControls?.length !== 1 ||
      paragraph.pageControls[0].control_node !== control.control_node ||
      controls.filter(owns).length !== 1 ||
      numbers?.length !== 1 ||
      number.unit !== 0 ||
      !number.source?.hwp5PageNumber ||
      source?.kind !== 0 ||
      source.attributes !== 0 ||
      source.paragraph !== control.paragraph ||
      source.current_unit !== 0 ||
      source.control_node !== number.numberNode ||
      source.control_node === control.control_node ||
      source.extra_bytes !== 0 ||
      control.unit !== 1 ||
      control.current_unit !== 8 ||
      control.attributes !== 0x0500 ||
      control.dash !== 45 ||
      control.extra_bytes !== 0 ||
      control.symbol !== 0 ||
      control.prefix !== 0 ||
      control.suffix !== 0
    )
      throw new Error('UnsupportedHwp5FooterPagePosition');
    return false;
  });
}
