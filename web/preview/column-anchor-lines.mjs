// A right-aligned square object in running text leaves the preceding lines
// at their full width. Split only a single unambiguous anchor in its paragraph.
export const columnOwner = ({ section, paragraph }) => `${section}:${paragraph}`;
export function columnAnchorLines(paragraphs, objects) {
  const candidates = new Map();
  for (const object of objects) {
    const key = columnOwner(object);
    candidates.set(key, candidates.has(key) ? null : object);
  }
  const lines = new Map();
  for (const p of paragraphs) {
    if (typeof p?.text !== 'string') continue;
    const key = columnOwner(p),
      object = candidates.get(key);
    if (!object) continue;
    const { anchorUnit, geometry, position, flow } = object;
    const rel = position?.relations;
    if (
      flow?.textWrap === 0 &&
      flow.textFlow === 3 &&
      geometry?.treatAsCharacter === false &&
      geometry.verticalOffset === 0 &&
      geometry.horizontalOffset === 0 &&
      object.caption == null &&
      position?.flags?.[1] === true &&
      rel?.[0] === 2 &&
      [2, 3].includes(rel[1]) &&
      rel[2] === 0 &&
      rel[3] === 2 &&
      Number.isSafeInteger(anchorUnit) &&
      anchorUnit > 0 &&
      p.text[anchorUnit] === '\ufffc' &&
      /[^\s\ufffc]/u.test(p.text.slice(0, anchorUnit)) &&
      /[^\s\ufffc]/u.test(p.text.slice(anchorUnit + 1))
    )
      lines.set(key, anchorUnit);
  }
  return lines;
}
