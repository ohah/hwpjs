// Existing Canvas face dimensions shared with AutoSize; not Hancom padding constants.
export const FORM_TEXT_LEFT = 3;
export const FORM_TEXT_CLIP = 2;
export const FORM_TEXT_WRAP_SIDES = 6;
export const FORM_COMBO_TEXT_CUT = 18;
export const FORM_CHOICE_SIZE = 16;
export const FORM_CHOICE_GAP = 4;

// Wrap from the actual text origin to the existing right clip boundary.
// Keep the ordinary field's minimum wrap inset for the default origin.
export function formTextWrapWidth(width, kind, textOffset = FORM_TEXT_LEFT) {
  const inset =
    kind === 'combo_box'
      ? textOffset + FORM_COMBO_TEXT_CUT - FORM_TEXT_CLIP
      : Math.max(FORM_TEXT_WRAP_SIDES, textOffset + FORM_TEXT_CLIP);
  return Math.max(0, width - inset);
}

// A doubled ampersand in a choice caption prints as one literal ampersand.
// The serialized caption stays intact for edits and source comparisons.
export function choiceCaptionText(caption) {
  return caption.replaceAll('&&', '&');
}

// A narrow source frame may have room for just the indicator. Do not
// record fully clipped lettering as searchable text. A glyph may overhang
// its origin, so use the ink edge in the same font and alignment.
export function choiceCaptionOutside(ctx, label, x, width) {
  return (
    width > 0 &&
    Number.isFinite(x) &&
    x >= width &&
    x - ctx.measureText(label).actualBoundingBoxLeft >= width
  );
}
