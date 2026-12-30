import { selectDrawingBrush } from './drawing-solid-fill.mjs';
import { selectedFillPlan } from './selected-fill-plan.mjs';
import { parallelShadow } from './drawing-shadow-policy.mjs';
import { hwp5DrawingPaintPlan } from './hwp5-drawing-paint-plan.mjs';

import { selectedRectangleImage } from './rectangle-image.mjs';

export function drawingFillPlan(content, drawing) {
  if (drawing.hwp5Style !== undefined) {
    const plan = hwp5DrawingPaintPlan(drawing.hwp5Style, { rectangle: drawing.source });
    return plan.state === 'planned' ? plan.fill : plan;
  }
  const selected = selectDrawingBrush(content, drawing);
  const fill = selectedRectangleImage(selected, drawing.source) ?? selectedFillPlan(selected);
  const source = drawing.source;
  if (
    source?.hwpxPolygon === true &&
    source.group_context &&
    source.rendering_polygon?.length === 2 &&
    source.polygon_closed === false &&
    source.stroke?.style === 1 &&
    source.stroke.width > 0 &&
    source.paint?.shadow_type === 0 &&
    fill.state === 'conical_gradient'
  )
    return { state: 'none' };
  const shadow = parallelShadow(drawing.source?.paint);
  return shadow && !['none', 'unavailable'].includes(fill.state) ? { ...fill, shadow } : fill;
}
