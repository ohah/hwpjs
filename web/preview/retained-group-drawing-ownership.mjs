import { isHwp5FloatingGroupCaption } from './hwp5-floating-group-caption.mjs';
// The inner group compositor keeps the owned paragraphs of explicitly selected roots.
export function retainedGroupDrawingOwnership(content, drawings, containers) {
  const fail = () => ({ state: 'unavailable', error: 'InvalidRetainedDrawingOwnership' });
  if (!Array.isArray(drawings) || !Array.isArray(containers)) return fail();
  const owners = new Set(),
    anchors = new Set(),
    ids = new Set();
  for (const c of containers) {
    if (
      !c ||
      !(content.containers ?? []).includes(c) ||
      c.source?.group_context !== null ||
      (c.source.geometry?.treat_as_character !== true && !isHwp5FloatingGroupCaption(content, c)) ||
      ![c.section, c.containerNode].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      anchors.has(`${c.section}:${c.containerNode}`)
    )
      return fail();
    owners.add(`${c.section}:${c.containerNode}`);
    anchors.add(`${c.section}:${c.containerNode}`);
  }
  for (const d of drawings) {
    const id = `${d?.section}:${d?.drawingNode}`,
      alone = d?.source?.group_context === null && d.source.geometry?.treat_as_character === true,
      root = alone ? d.drawingNode : d?.source?.group_context?.root_anchor;
    // A drawing of its own that stands in the text line is its own anchor.
    if (alone) anchors.add(id);
    if (
      ![root, d?.section, d?.drawingNode].every((n) => Number.isSafeInteger(n) && n >= 0) ||
      ids.has(id) ||
      !anchors.has(`${d.section}:${root}`) ||
      (content.drawings ?? []).some(
        (active) => active.section === d.section && active.drawingNode === d.drawingNode,
      )
    )
      return fail();
    ids.add(id);
    owners.add(id);
  }
  return { state: 'selected', owners, anchors };
}
