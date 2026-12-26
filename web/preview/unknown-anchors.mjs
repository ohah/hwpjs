import { measureWithoutAnchors } from './anchor-unit-lookup.mjs';

// Above every node of a file, so that no known object has the same one.
const FIRST_NODE = 2 ** 40;
const place = (section, paragraph, unit) => `${section}:${paragraph}:${unit}`;

/** Every place in the text that something in the document is known to stand at. */
function knownPlaces(content) {
  const known = new Set();
  const add = (section, paragraph, item) => {
    for (const unit of [
      item.anchorUnit,
      item.unit,
      item.current_unit,
      item.owner?.anchorUnit,
      // This one counts paragraphs from one.
      item.source?.owner?.anchor_unit,
    ])
      if (Number.isSafeInteger(unit)) known.add(place(section, paragraph, unit));
  };
  for (const items of Object.values(content))
    if (Array.isArray(items))
      for (const item of items) {
        if (!item || typeof item !== 'object' || item.section === undefined) continue;
        const paragraph =
          item.hostParagraph ?? item.paragraph ?? (item.source?.owner?.paragraph ?? NaN) - 1;
        if (typeof item.text !== 'string') add(item.section, paragraph, item);
      }
  for (const paragraph of content.paragraphs)
    for (const items of Object.values(paragraph))
      if (Array.isArray(items))
        for (const item of items)
          if (item && typeof item === 'object') add(paragraph.section, paragraph.paragraph, item);
  return known;
}

/**
 * A file can hold an object of a kind that nobody can name. It cannot be drawn, but the tables on
 * its paragraph still can: its place in the text takes no room. The same goes for a paragraph of
 * nothing but objects.
 */
export function withUnknownAnchors(content, measure) {
  const same = { content, measure };
  const hosts = new Set(
    (content.tables ?? [])
      .filter((table) => table.parentTableNode == null)
      .map((table) => `${table.section}:${table.hostParagraph}`),
  );
  const paragraphs = content.paragraphs.filter(
    (row) =>
      /^\ufffc+$/.test(row.text ?? '') ||
      (hosts.has(`${row.section}:${row.paragraph}`) &&
        row.text?.indexOf('\ufffc') !== row.text?.lastIndexOf('\ufffc')),
  );
  if (!paragraphs.length) return same;
  const known = knownPlaces(content),
    anchors = [];
  for (const { section, paragraph, text } of paragraphs)
    for (let unit = 0; unit < text.length; unit++)
      if (text[unit] === '\ufffc' && !known.has(place(section, paragraph, unit)))
        anchors.push({ section, paragraph, anchorUnit: unit, node: FIRST_NODE + anchors.length });
  if (!anchors.length) return same;
  return {
    content: {
      ...content,
      floatingDrawingAnchors: [...(content.floatingDrawingAnchors ?? []), ...anchors],
    },
    measure: measureWithoutAnchors(measure, anchors),
  };
}
