const uint = (value) => Number.isInteger(value) && value >= 0 && value <= 0xffffffff;

/** Both formats give the first and the last place of the text that a memo is about, or nothing. */
export function isMemoText(text) {
  if (text === undefined || text === null) return true;
  const { start, end } = text;
  return (
    [start?.paragraph, start?.unit, end?.paragraph, end?.unit].every(uint) &&
    (start.paragraph < end.paragraph ||
      (start.paragraph === end.paragraph && start.unit <= end.unit))
  );
}
