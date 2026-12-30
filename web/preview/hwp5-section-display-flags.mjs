const hideEmptyLines = 0x80000;
const firstPage = { header: 1, footer: 2, masterPage: 4, border: 8, fill: 16, pageNumber: 32 };
// The first six bits, and the border and the background of the first page only. The plan of the
// page borders reads the parts that are about them.
const known = hideEmptyLines | 0x3f | 0x300;

/** What the first page of a section does not show, or null when it shows everything. */
export function hwp5FirstPageHiding(source) {
  const hidden = Object.entries(firstPage).filter(([, bit]) => source?.flags & bit);
  return hidden.length ? Object.fromEntries(hidden.map(([part]) => [part, true])) : null;
}

// The original section value remains intact. Empty-line support requires the
// current native flow proof; a legacy WASM without that field stays strict.
export function hwp5SectionDisplayFlags(source, content, hasMasterPage = false) {
  const flags = source?.flags;
  // An odd start needs no inserted page at the start of a single section (table 130).
  const oddFirstOnly =
    source?.section === 0 &&
    source.page_start === 0 &&
    content.sectionSources?.length === 1 &&
    content.sectionSources[0] === source;
  const allowed = oddFirstOnly ? known | (2 << 20) : known;
  if (
    !Number.isInteger(flags) ||
    flags < 0 ||
    flags > 0xffffffff ||
    (!hasMasterPage && (flags & ~allowed) !== 0)
  )
    return { supported: false };
  if (!(flags & hideEmptyLines)) return { supported: true, hideFirstEmptyLine: false };
  const flows = content.currentParagraphFlows?.filter(
    (row) => row.section === source.section && row.top_level === true,
  );
  if (
    !flows?.length ||
    content.flowSourceErrors?.some((row) => row.section === source.section) ||
    flows.some((row) => typeof row.empty_line_eligible !== 'boolean')
  )
    return { supported: false };
  return { supported: true, hideFirstEmptyLine: true };
}
