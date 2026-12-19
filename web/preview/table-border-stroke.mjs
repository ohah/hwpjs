const mm = (value) => (value * 96) / 25.4;

// Hancom PDF for 복학원서.hwpx emits 0.36 pt butt strokes with 0.48 pt ink,
// 0.72 pt gaps and a 0.12 pt head overhang for the shared 0.12 mm DASH edge.
export const sharedDottedBorder = Object.freeze({
  width: 0.48,
  dash: Object.freeze([0.64, 0.96]),
  offset: 0,
  extension: 0,
  startExtension: 0.16,
});

// Hancom's exam table starts at the top grid edge and clips the final ink segment at the bottom.
export const verticalDotBorder = Object.freeze({
  width: 0.8,
  dash: Object.freeze([(4.077 * 4) / 3, (2.518 * 4) / 3]),
  offset: 0,
  extension: 0,
});

// Measured from the legacy noori.html fixture SVG, not a Hancom rendering oracle:
// nominal 0.5 mm DOUBLE_SLIM -> two 0.12 mm strokes, centers 0.37 mm
// apart, endpoints extended 0.06 mm. SVG coordinates have 0.01 mm precision;
// the symmetric +/-0.185 centers differ from its rounded paths by <=0.005 mm.
// Other nominal widths have no measured profile and stay unsupported.
export function tableBorderStrokeParts(stroke) {
  if (!Number.isFinite(stroke?.width) || stroke.width <= 0) return null;
  // For the isolated 0.1 mm perimeter, approximate the ink/gap ratio
  // of the measured 0.12 mm case, with no extension into adjoining cells.
  if (stroke.pattern === 'perimeter-dot') {
    const width = mm(0.1);
    return stroke.compound === undefined &&
      stroke.width === width &&
      [0, 1, 2, 3].includes(stroke.edge) &&
      stroke.color === '#000000'
      ? [{ width, dash: [(width * 4) / 3, width * 2], offset: 0, extension: 0 }]
      : null;
  }
  if (stroke.pattern === 'vertical-dot')
    return stroke.compound === undefined &&
      stroke.width === mm(0.2) &&
      [0, 1].includes(stroke.edge) &&
      typeof stroke.color === 'string' &&
      stroke.color.toUpperCase() === '#000000'
      ? [verticalDotBorder]
      : null;
  if (stroke.pattern !== undefined)
    return stroke.pattern === 'dotted' &&
      stroke.compound === undefined &&
      stroke.width === mm(0.12) &&
      [2, 3].includes(stroke.edge)
      ? [sharedDottedBorder]
      : null;
  if (stroke.compound === undefined) return [{ width: stroke.width, offset: 0, extension: 0 }];
  if (stroke.compound !== 'DOUBLE_SLIM' || stroke.width !== mm(0.5)) return null;
  return [-1, 1].map((sign) => ({
    width: mm(0.12),
    offset: sign * mm(0.185),
    extension: mm(0.06),
  }));
}
