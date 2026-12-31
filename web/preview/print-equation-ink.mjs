import { simpleEquationPaint } from './floating-equation.mjs';

// The parser counts primitives before seeing font measurements. Require the
// entire measured layout, even for an expression containing only ASCII text.
const positive = (n) => Number.isFinite(n) && n > 0;
const uint = (n) => Number.isSafeInteger(n) && n >= 0;
// Native resolves the command and its spelling. This is the printable
// vocabulary, including only commands for which a glyph run is expected.
const functions = new Set(
  'sin cos tan cot sec cosec csc sinh cosh tanh coth log ln lg arcsin arccos arctan asin acos atan arc if for and hom ker deg arg dim Pr exp det gcd lcm mod max min lim Lim'.split(
    ' ',
  ),
);
const utf8 = new TextEncoder();
const symbols = new Set(
  'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρςστυφχψωϑϖϒ' +
    '+−=(),>△×⋅≥<≒⋯…⋮⋱′∼∞∠≤≠±∓÷∈∉∩∪⊂⊃⊆⊇∋≡≪≫⋘⋙!*/.:;?%|[]-' +
    'ℵıȷ℧ℏℓ℘ℑÅ∅∂≓ℒ▽⊾⊥⊤※#⌂⊓⊔⊕⊖⊗⊙⊘∨∧⊎∘•∗★○∔∃∀¬∕∖⊏⊐⊑⊒≺≻∴∵≐≈≃≅∷≍≎⋄⊻†‡∡∢⊢⊣⊨∝℃℉‰‱°' +
    '←→⇐⇒↑⇑↓⇓↕⇕↔⇔∣∥↦↖↗↙↘↩↪∑∏∐⋂⋃⨅⨆⨁⨂⨀⋁⋀∾◦□․',
);
function supportedRequest({ role, text, source_start, source_end, size, style }) {
  if (
    !positive(size) ||
    typeof style?.bold !== 'boolean' ||
    typeof style?.italic !== 'boolean' ||
    typeof text !== 'string'
  )
    return false;
  const bytes = source_end - source_start;
  switch (role) {
    case 'identifier':
      return (
        text.length === bytes && /^[A-Za-z]{1,9}$/.test(text) && text.toLowerCase() !== 'image'
      );
    case 'number':
      return text.length === bytes && /^[0-9]+(?:\.[0-9]+)?$/.test(text);
    case 'symbol':
      return symbols.has(text);
    case 'function':
      return !style.italic && !style.bold && text.length === bytes && functions.has(text);
    case 'text':
      // Direct Unicode input is a text token, even for the minus sign.
      return (
        text.length > 0 &&
        utf8.encode(text).length === bytes &&
        Array.from(text).every(
          (ch) =>
            /^[가-힣Α-ΡΣ-Ωα-ω㈎-㈜㉠-㉭①-⑳]$/u.test(ch) ||
            (ch.codePointAt(0) > 127 && symbols.has(ch)),
        )
      );
    case 'quoted':
      return (
        /^[가-힣Α-ΡΣ-Ωα-ωA-Za-z0-9 .,+(){}=-]+$/u.test(text) &&
        text.trim().length > 0 &&
        utf8.encode(text).length + 2 === bytes
      );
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
function resolvedFontScopes(ink, plan, layout) {
  const expected = ink.resolved_font_scopes ?? 0;
  const before = plan.recovery_diagnostics;
  const after = layout?.recovery_diagnostics;
  if (
    !uint(expected) ||
    !Array.isArray(before) ||
    !Array.isArray(after) ||
    before.length !== expected ||
    after.length !== expected
  )
    return false;
  return before.every(
    (item, i) =>
      item?.kind === 'unresolved_font_script_scope' &&
      uint(item.offset) &&
      item.offset < ink.source_bytes &&
      item.kind === after[i]?.kind &&
      item.offset === after[i]?.offset,
  );
}
export function printableInlineEquation(paint) {
  const { plan, layout } = paint;
  if (plan?.recovered_delimiter || layout?.recovered_delimiter) return false;
  if (!plan || !Object.hasOwn(plan, 'inline_print_ink')) return simpleEquationPaint(paint);
  const ink = plan.inline_print_ink;
  if (
    !ink ||
    !uint(ink.source_bytes) ||
    ink.source_bytes > 1024 * 1024 ||
    plan.ready !== true ||
    plan.blockers?.length !== 0 ||
    plan.recovered_open_groups !== 0 ||
    !resolvedFontScopes(ink, plan, layout) ||
    layout?.recovered_open_groups !== 0 ||
    !positive(layout.box?.width) ||
    !positive(layout.box?.ascent + layout.box?.descent) ||
    !Array.isArray(plan.requests) ||
    !plan.requests.length ||
    plan.requests.length !== ink.glyphs ||
    !Array.isArray(paint.measuredLabels) ||
    paint.measuredLabels.length !== ink.glyphs
  )
    return false;
  for (const field of ['glyphs', 'paths', 'curves', 'rectangles', 'rules']) {
    if (!Array.isArray(layout[field]) || layout[field].length !== ink[field] || ink[field] > 65536)
      return false;
  }
  const order = ink.glyph_order;
  if (
    order != null &&
    (!Array.isArray(order) || order.length !== ink.glyphs || new Set(order).size !== ink.glyphs)
  )
    return false;
  const spans = [];
  const nodes = new Set();
  for (const [i, request] of plan.requests.entries()) {
    const label = paint.measuredLabels[i];
    if (
      !uint(request?.node) ||
      label?.node !== request.node ||
      label.text !== request.text ||
      label.role !== request.role ||
      label.start !== request.source_start ||
      label.end !== request.source_end ||
      nodes.has(request.node) ||
      !uint(request.source_start) ||
      !uint(request.source_end) ||
      request.source_end <= request.source_start ||
      request.source_end > ink.source_bytes ||
      !supportedRequest(request) ||
      (order != null && (!uint(order[i]) || order[i] >= ink.glyphs)) ||
      layout.glyphs[i]?.request !== (order == null ? i : order[i])
    )
      return false;
    nodes.add(request.node);
    spans.push(request);
  }
  // For x^2_1 the engine measures subscript 1 before superscript 2.
  // Require disjoint byte spans without changing measurement or paint order.
  spans.sort((a, b) => a.source_start - b.source_start);
  if (spans.some((r, i) => i > 0 && r.source_start < spans[i - 1].source_end)) return false;
  return (
    layout.rules.every((r) => positive(r?.width) && positive(r.thickness)) &&
    layout.rectangles.every((r) => positive(r?.width) && positive(r.height)) &&
    layout.paths.every((s) => inkStroke(s, 5)) &&
    layout.curves.every((s) => inkStroke(s, 7))
  );
}
