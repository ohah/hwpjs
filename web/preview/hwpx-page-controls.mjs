const key = (section, value) => `${section}:${value}`;

export function hwpxPageControlOwners(content) {
  const paragraphs = new Map(
    content.paragraphs.map((row) => [key(row.section, row.paragraph), row]),
  );
  const owners = new Map();
  const flowOwners = new Map();
  for (const flow of content.paragraphFlows ?? []) {
    if (flow.top_level !== true || flow.host !== 'body') continue;
    const id = key(flow.section, flow.source_node);
    const paragraphKey = key(flow.section, flow.paragraph);
    flowOwners.set(paragraphKey, flow.source_node);
    owners.set(id, owners.has(id) ? null : paragraphs.get(paragraphKey));
  }
  return (section, control) => {
    if (control.paragraph == null) return owners.get(key(section, control.sourceNode));
    const id = key(section, control.paragraph);
    return flowOwners.get(id) === control.sourceNode ? paragraphs.get(id) : null;
  };
}

/** The page where a paragraph begins, or undefined when the scene does not show it. */
function pageOfOwners(layout) {
  const spans = new Map();
  // A paragraph that only carries a table has no line of its own; the page is that of the first
  // line after it, which is in the table.
  const following = (owner) => {
    let next = null;
    for (const row of layout.rows)
      if (
        row.kind === 'text' &&
        !row.pageArea &&
        row.section === owner.section &&
        row.paragraph > owner.paragraph &&
        (!next || row.paragraph < next.paragraph)
      )
        next = row;
    return next && { first: next.pageOrdinal };
  };
  for (const row of layout.rows) {
    if (row.kind !== 'text' || !Number.isInteger(row.pageOrdinal) || row.pageArea) continue;
    const id = key(row.section, row.paragraph);
    const span = spans.get(id);
    if (!span) spans.set(id, { first: row.pageOrdinal });
    else span.first = Math.min(span.first, row.pageOrdinal);
  }
  return (owner) => {
    const span = owner && (spans.get(key(owner.section, owner.paragraph)) ?? following(owner));
    return span && layout.pages[span.first] ? span.first : undefined;
  };
}

/** The number positions of a section by the page that each begins on. The last one of a page holds. */
export function hwpxPageNumberPositions(section, ownerFor, layout) {
  const pageOf = pageOfOwners(layout);
  const byPage = new Map();
  let page = null;
  for (const position of [section.position, ...(section.laterPositions ?? [])]) {
    if (!position) continue;
    // One without a line on a page acts with the one before it, or from the start of the section.
    page = pageOf(ownerFor(section.section, position)) ?? page;
    byPage.set(page, position);
  }
  return byPage;
}

/** The page a control acts on: the one where the paragraph that holds it begins. */
export function bindHwpxPageControls(sections, ownerFor, layout, include = () => true) {
  const pageOf = pageOfOwners(layout);
  const controlsByPage = new Map();
  for (const section of sections) {
    for (const control of section.controls) {
      if (!include(control)) continue;
      const page = pageOf(ownerFor(section.section, control));
      if (page === undefined) return null;
      const pageControls = controlsByPage.get(page) ?? {};
      pageControls[control.kind] = control.value;
      if (control.kind === 'hide') {
        if (control.hideHeader) pageControls.hideHeader = true;
        if (control.hideFooter) pageControls.hideFooter = true;
      }
      controlsByPage.set(page, pageControls);
    }
  }
  return controlsByPage;
}

/**
 * The number of every page in the only section of `content`. A later section goes on from
 * `pageSettings[0].nextPageNumber` unless it sets a number of its own. Returns undefined
 * when the source does not decide the numbers.
 */
/** A section that must start on an odd or even page does so already with this number. */
export const startsOnParity = (parity, number) =>
  parity === 'BOTH' ||
  (parity === 'ODD' ? number % 2 === 1 : parity === 'EVEN' && number % 2 === 0);

export function hwpxSectionPageNumbers(content, body) {
  const source = content.hwpxPageNumberSource,
    [setting] = content.pageSettings;
  const declaration = source?.sections?.find((row) => row.section === setting.section_ordinal);
  if (!declaration) return undefined;
  const controls = bindHwpxPageControls([declaration], hwpxPageControlOwners(content), body);
  if (!controls) return undefined;
  let number =
    declaration.startPage ||
    (setting.nextPageNumber ??
      (declaration === source.sections[0] ? source.initialPage : undefined));
  const numbers = [];
  for (const ordinal of body.pages.keys()) {
    number = controls.get(ordinal)?.restart ?? number;
    if (!Number.isInteger(number) || number < 1 || number > 0xffffffff) return undefined;
    if (!numbers.length && !startsOnParity(declaration.parity, number)) return undefined;
    numbers.push(number++);
  }
  return numbers;
}

export function hwpxPageAreaHiding(content, body) {
  const controls = content.hwpxPageNumberSource?.sections?.filter(
    (section) => section.section === content.pageSettings[0].section_ordinal,
  );
  const hidesArea = (control) =>
    control.kind === 'hide' && (control.hideHeader || control.hideFooter);
  if (!controls?.some((section) => section.controls.some(hidesArea))) return new Map();
  return bindHwpxPageControls(controls, hwpxPageControlOwners(content), body, hidesArea);
}
