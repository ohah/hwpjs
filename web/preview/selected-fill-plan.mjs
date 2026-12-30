import { opaqueAlpha, selectedSolidFill } from './drawing-solid-fill.mjs';
import { selectedGradientSource } from './drawing-gradient-source.mjs';
import { selectedPatternFill } from './drawing-pattern-fill.mjs';
import { gradientStepStops, supportsCone, coneGradient } from './gradient-step-stops.mjs';

/**
 * Files converted from HWP 3 keep a plain color beside a gradation. The gradation is what the shape
 * was given, and the color stands in for a kind that is not drawn yet.
 */
function eachBrushOf(selected) {
  const { state, brush, nodes } = selected;
  if (state !== 'selected' || brush.direct_children !== 2 || brush.other_attributes !== 0)
    return null;
  const [plain, gradation, ...rest] = nodes.filter((node) => node.parent_node_index === null);
  if (plain?.kind !== 'win_brush' || gradation?.kind !== 'gradation' || rest.length) return null;
  const only = (kept) => ({ ...selected, brush: { ...brush, direct_children: 1 }, nodes: kept });
  return [only(nodes.filter((node) => node !== plain)), only([plain])];
}

// Consume verified source selection from either a drawing or a table resource.
export function selectedFillPlan(selected, projectSource = (source) => source) {
  const brushes = eachBrushOf(selected);
  if (brushes) {
    const [gradation, plain] = brushes.map((brush) => selectedFillPlan(brush, projectSource));
    return gradation.state === 'unavailable' ? plain : gradation;
  }
  const solid = selectedSolidFill(selected);
  if (solid.error === 'UnsupportedDrawingSolidFill')
    return projectSource(selectedPatternFill(selected));
  if (solid.state !== 'unavailable' || solid.error !== 'UnsupportedDrawingFillVariant')
    return projectSource(solid);
  let source = selectedGradientSource(selected);
  if (source.state !== 'gradient_source') return source;
  if (
    !['LINEAR', 'RADIAL', 'SQUARE', 'CONICAL'].includes(source.type) ||
    !opaqueAlpha(source.alpha) ||
    !/^-?\d+$/.test(source.angle ?? '') ||
    !/^\d+$/.test(source.step ?? '') ||
    !/^\d+$/.test(source.stepCenter ?? '')
  )
    return { state: 'unavailable', error: 'UnsupportedDrawingGradientPlan' };
  const angle = Number(source.angle);
  const center = source.center.map((value) => (/^\d+$/.test(value ?? '') ? Number(value) : NaN));
  if (
    !Number.isSafeInteger(angle) ||
    (source.type === 'CONICAL' && !supportsCone(angle, ...center)) ||
    (source.type !== 'LINEAR' && !center.every((value) => value <= 100))
  )
    return { state: 'unavailable', error: 'UnsupportedDrawingGradientPlan' };
  source = projectSource(source);
  if (source.state !== 'gradient_source') return source;
  try {
    const stops = gradientStepStops(source.colors, Number(source.step), Number(source.stepCenter));
    if (!stops.length) return { state: 'none' };
    if (source.type === 'CONICAL') return coneGradient(stops, angle, ...center);
    return source.type !== 'LINEAR'
      ? {
          state: source.type === 'SQUARE' ? 'square_gradient' : 'center_gradient',
          ...(source.type === 'SQUARE' && { angle }),
          center: center.map((value) => value / 100),
          stops,
          rasterParity: 'unverified',
        }
      : { state: 'linear_gradient', angle, stops, rasterParity: 'unverified' };
  } catch (error) {
    return { state: 'unavailable', error: error.message };
  }
}
