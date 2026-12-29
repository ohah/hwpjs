export const inlineObjectAnchorKey = (section, paragraph, unit) =>
  `${section}:${paragraph}:${unit}`;

// Delegating compositors retain validated ownership while measuring elsewhere.
export function inlineObjectAnchorIndex(content) {
  const values = content.inlineObjectAnchors === undefined ? [] : content.inlineObjectAnchors,
    index = new Map(),
    identities = new Set();
  const invalid = () => ({ state: 'unavailable', error: 'InvalidInlineObjectAnchors' });
  if (!Array.isArray(values) || values.length > 10000) return invalid();
  if (!values.length) return { state: 'indexed', index };
  const byParagraph = new Map();
  for (const paragraph of content.paragraphs ?? []) {
    const { section, paragraph: number } = paragraph;
    if (!Number.isSafeInteger(section) || !Number.isSafeInteger(number)) continue;
    const key = `${section}:${number}`;
    byParagraph.set(key, byParagraph.has(key) ? null : paragraph);
  }
  for (const anchor of values) {
    if (
      !anchor ||
      ![anchor.section, anchor.paragraph, anchor.anchorUnit, anchor.node].every(
        (value) => Number.isSafeInteger(value) && value >= 0,
      )
    )
      return invalid();
    const id = `${anchor.section}:${anchor.node}`,
      key = inlineObjectAnchorKey(anchor.section, anchor.paragraph, anchor.anchorUnit);
    const owner = byParagraph.get(`${anchor.section}:${anchor.paragraph}`);
    // A caller that places the object later hands every part of the document the whole list.
    if (anchor.placedLater && owner === undefined) continue;
    if (
      identities.has(id) ||
      index.has(key) ||
      !owner ||
      owner.text?.[anchor.anchorUnit] !== '\ufffc' ||
      content.tables?.some(
        (table) =>
          table.section === anchor.section &&
          table.hostParagraph === anchor.paragraph &&
          table.anchorUnit === anchor.anchorUnit,
      )
    )
      return invalid();
    identities.add(id);
    index.set(key, anchor);
  }
  return { state: 'indexed', index };
}
