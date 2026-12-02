import { isHwp5FloatingGroupCaption } from './hwp5-floating-group-caption.mjs';
import { layoutDrawingBodyContent } from './drawing-body-content-layout.mjs';

// The outer compositor owns standalone drawings; the inner group keeps its children.
export function layoutGroupDrawingBody(
  content,
  measure,
  maxRows,
  layoutBody,
  wrappedPolygons = [],
) {
  const active = (content.drawings ?? []).filter((d) => d.source?.group_context === null);
  const retainedDrawings = (content.drawings ?? []).filter((d) => d.source?.group_context !== null);
  const retainedContainers = (content.containers ?? []).filter(
    (c) =>
      (c.source?.group_context === null && c.source.geometry?.treat_as_character === true) ||
      isHwp5FloatingGroupCaption(content, c),
  );
  if (!active.length) return { state: 'unavailable', error: 'MissingStandaloneGroupDrawings' };
  return layoutDrawingBodyContent({ ...content, drawings: active }, measure, maxRows, layoutBody, {
    retainedDrawings,
    retainedContainers,
    wrappedPolygons,
  });
}
