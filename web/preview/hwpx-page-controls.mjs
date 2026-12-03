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

/** Resolve a source owner only when its text occupies a single physical sheet. */
export function bindHwpxPageControls(sections, ownerFor, layout, include = () => true) {
  const spans = new Map();
  for (const row of layout.rows) {
    if (row.kind !== 'text' || !Number.isInteger(row.pageOrdinal) || row.pageArea) continue;
    const id = key(row.section, row.paragraph);
    const span = spans.get(id);
    if (!span) spans.set(id, { first: row.pageOrdinal, last: row.pageOrdinal });
    else {
      span.first = Math.min(span.first, row.pageOrdinal);
      span.last = Math.max(span.last, row.pageOrdinal);
    }
  }
  const controlsByPage = new Map();
  for (const section of sections) {
    for (const control of section.controls) {
      if (!include(control)) continue;
      const owner = ownerFor(section.section, control);
      const span = owner && spans.get(key(owner.section, owner.paragraph));
      if (!span || span.first !== span.last || !layout.pages[span.first]) return null;
      const pageControls = controlsByPage.get(span.first) ?? {};
      pageControls[control.kind] = control.value;
      if (control.kind === 'hide') {
        if (control.hideHeader) pageControls.hideHeader = true;
        if (control.hideFooter) pageControls.hideFooter = true;
      }
      controlsByPage.set(span.first, pageControls);
    }
  }
  return controlsByPage;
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
