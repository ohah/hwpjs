import { pageReferenceBoxes } from './page-reference-boxes.mjs';

// A merged HWPX section can reset its margins at an explicit page break.
// Only use settings between a body paragraph and its own leading column
// declaration. Do not guess a physical page from an XML element index.
export function withPageBreakMargins(content, first) {
  const settings = content.pageSettings;
  if (
    content.format !== 'hwpx' ||
    content.window ||
    first.length !== 1 ||
    !Array.isArray(content.paragraphFlows)
  )
    return content;
  const base = first[0];
  const starts = new Map();
  let previous = -1;
  for (const setting of settings) {
    if (
      !setting ||
      !Number.isSafeInteger(setting.element_index) ||
      setting.element_index <= previous ||
      setting.width !== base.width ||
      setting.height !== base.height ||
      setting.orientation !== base.orientation ||
      setting.gutter_type !== base.gutter_type ||
      setting.duplicate_margins !== 0 ||
      pageReferenceBoxes(setting, { x: 0, y: 0 }).state !== 'placed'
    )
      return content;
    previous = setting.element_index;
  }
  let index = 0;
  let lastNode = -1;
  let lastDeclaration = -1;
  for (const flow of content.paragraphFlows) {
    if (!flow) return content;
    if (flow.host !== 'body' || flow.top_level !== true) continue;
    if (
      flow.section !== base.section_ordinal ||
      !Number.isSafeInteger(flow.source_node) ||
      flow.source_node <= lastNode ||
      flow.source_node <= lastDeclaration
    )
      return content;
    lastNode = flow.source_node;
    const setting = settings[index];
    if (!setting) continue;
    const declaration = flow.column_changes?.[0];
    if (declaration?.unit !== 0 || declaration.declaration?.owner_node !== flow.source_node)
      continue;
    const end = declaration.declaration.declaration_node;
    if (!Number.isSafeInteger(end) || end <= setting.element_index) continue;
    if (
      flow.source_node >= setting.element_index ||
      flow.page_break !== true ||
      flow.column_break === true ||
      flow.column_changes.length !== 1
    )
      return content;
    lastDeclaration = end;
    starts.set(flow, setting.margin);
    index++;
  }
  if (index !== settings.length) return content;
  return {
    ...content,
    paragraphFlows: content.paragraphFlows.map((f) =>
      starts.has(f) ? { ...f, pageBreakMargin: starts.get(f) } : f,
    ),
  };
}
