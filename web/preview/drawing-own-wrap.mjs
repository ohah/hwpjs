// Group members inherit placement from their root. Their local flow defaults
// are not independent body-wrapping instructions. A drawing treated as a character
// sits in its line, so its stored wrap and position flags have no effect.
export function drawingHasOwnWrap(drawing) {
  return (
    drawing?.source?.group_context == null &&
    drawing?.source?.geometry?.treat_as_character !== true &&
    [0, 1].includes(drawing?.source?.flow?.text_wrap)
  );
}
