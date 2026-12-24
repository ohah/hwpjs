import { drawingPageReference } from './drawing-page-reference.mjs';
import { placeGroupedShape } from './grouped-shape-placement.mjs';

export function projectGroupedShape(drawing, root, paragraphs, pageRows) {
  if (drawing?.source?.group_context?.root_anchor !== root?.container_node)
    return { state: 'unavailable', error: 'GroupRootBindingMismatch' };
  // The group as a whole stands at the anchor, so its own relations choose the reference.
  const selected = drawingPageReference({ ...drawing, source: root }, paragraphs, pageRows);
  if (selected.state !== 'selected') return selected;
  const result = placeGroupedShape(root, drawing.source.rendering_corners, selected.boxes, {
    host: selected.host,
    anchor: {
      section: drawing.section,
      paragraph: drawing.hostParagraph,
      unit: drawing.anchorUnit,
    },
  });
  if (result.state !== 'placed') return result;
  return {
    ...result,
    pageOrdinal: selected.host.pageOrdinal,
    referenceBoxes: selected.host.referenceBoxes,
  };
}
