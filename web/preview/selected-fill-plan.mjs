import { opaqueAlpha, selectedSolidFill } from './drawing-solid-fill.mjs';
import { selectedGradientSource } from './drawing-gradient-source.mjs';
import { selectedPatternFill } from './drawing-pattern-fill.mjs';
import { gradientStepStops } from './gradient-step-stops.mjs';

// Consume verified source selection from either a drawing or a table resource.
export function selectedFillPlan(selected, projectSource = (source) => source) {
  const solid = selectedSolidFill(selected);
  if (solid.error === 'UnsupportedDrawingSolidFill')
    return projectSource(selectedPatternFill(selected));
  if (solid.state !== 'unavailable' || solid.error !== 'UnsupportedDrawingFillVariant')
    return projectSource(solid);
  let source = selectedGradientSource(selected);
  if (source.state !== 'gradient_source') return source;
  if (
    !['LINEAR', 'RADIAL'].includes(source.type) ||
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
    (source.type === 'RADIAL' && !center.every((value) => value <= 100))
  )
    return { state: 'unavailable', error: 'UnsupportedDrawingGradientPlan' };
  source = projectSource(source);
  if (source.state !== 'gradient_source') return source;
  try {
    const stops = gradientStepStops(source.colors, Number(source.step), Number(source.stepCenter));
    if (!stops.length) return { state: 'none' };
    return source.type === 'RADIAL'
      ? {
          state: 'center_gradient',
          center: center.map((value) => value / 100),
          stops,
          rasterParity: 'unverified',
        }
      : { state: 'linear_gradient', angle, stops, rasterParity: 'unverified' };
  } catch (error) {
    return { state: 'unavailable', error: error.message };
  }
}
