import { simpleEquationPaint } from './floating-equation.mjs';

// The parser counts primitives before seeing font measurements. Require the
// entire measured layout, even for an expression containing only ASCII text.
const positive = (n) => Number.isFinite(n) && n > 0;
const uint = (n) => Number.isSafeInteger(n) && n >= 0;
function supportedRequest({ role, text }) {
  if (typeof text !== 'string') return false;
  switch (role) {
    case 'identifier':
      return /^[A-Za-z]{1,9}$/.test(text) && text.toLowerCase() !== 'image';
    case 'number':
      return /^[0-9]+(?:\.[0-9]+)?$/.test(text);
    case 'symbol':
      return /^[=+−(),>△→π∑×λ≥<≒-]$/u.test(text);
    case 'function':
      return text === 'lim' || text === 'sin';
    default:
      return false;
  }
}
function inkStroke(stroke, length) {
  const points = stroke?.points;
  return (
    positive(stroke?.thickness) &&
    Array.isArray(points) &&
    points.length === length &&
    points.every((p) => Number.isFinite(p?.x) && Number.isFinite(p?.y)) &&
    points.some((p) => p.x !== points[0].x || p.y !== points[0].y)
  );
}
export function printableInlineEquation(paint) {
  const { plan, layout } = paint;
  if (!plan || !Object.hasOwn(plan, 'inline_print_ink')) return simpleEquationPaint(paint);
  const ink = plan.inline_print_ink;
  if (
    !ink ||
    !uint(ink.source_bytes) ||
    ink.source_bytes > 1024 * 1024 ||
    plan.ready !== true ||
    plan.blockers?.length !== 0 ||
    plan.recovered_open_groups !== 0 ||
    plan.recovery_diagnostics?.length !== 0 ||
    layout?.recovered_open_groups !== 0 ||
    layout.recovery_diagnostics?.length !== 0 ||
    !positive(layout.box?.width) ||
    !positive(layout.box?.ascent + layout.box?.descent) ||
    !Array.isArray(plan.requests) ||
    !plan.requests.length ||
    plan.requests.length !== ink.glyphs
  )
    return false;
  for (const field of ['glyphs', 'paths', 'curves', 'rectangles', 'rules']) {
    if (!Array.isArray(layout[field]) || layout[field].length !== ink[field] || ink[field] > 65536)
      return false;
  }
  let end = 0;
  const nodes = new Set();
  for (const [i, request] of plan.requests.entries()) {
    if (
      !uint(request?.node) ||
      nodes.has(request.node) ||
      !uint(request.source_start) ||
      request.source_start < end ||
      !uint(request.source_end) ||
      request.source_end <= request.source_start ||
      request.source_end > ink.source_bytes ||
      !supportedRequest(request) ||
      layout.glyphs[i]?.request !== i
    )
      return false;
    nodes.add(request.node);
    end = request.source_end;
  }
  return (
    layout.rules.every((r) => positive(r?.width) && positive(r.thickness)) &&
    layout.rectangles.every((r) => positive(r?.width) && positive(r.height)) &&
    layout.paths.every((s) => inkStroke(s, 5)) &&
    layout.curves.every((s) => inkStroke(s, 7))
  );
}
