/** The headings of a document as the bookmarks of its PDF. */
const MAX_HEADINGS = 5000;
// oxlint-disable-next-line no-control-regex
const visible = (text) => text.replace(/[\u0000-\u001f\u007f\ufffc\ufffb]/g, ' ').trim();

function levelOf({ paragraphShape: shape }) {
  if (shape?.heading) return shape.heading.kind === 'outline' ? (shape.heading.level ?? 0) + 1 : 0;
  return shape?.headingKind === 1 ? (shape.headingLevel ?? 0) + 1 : 0;
}

/** Headings of the content that is printed, in their order. */
export function printHeadings(content) {
  const headings = [];
  for (const paragraph of content.paragraphs ?? []) {
    const level = levelOf(paragraph);
    if (!level || headings.length >= MAX_HEADINGS) continue;
    const words = visible(paragraph.text ?? '');
    if (!words) continue;
    const number = paragraph.numberingLabel?.text?.trim();
    headings.push({
      level,
      title: (number ? `${number} ${words}` : words).slice(0, 400),
      section: paragraph.section,
      paragraph: paragraph.paragraph,
    });
  }
  return headings;
}

/** The page and the height in it where each heading begins. Those that no page shows are left out. */
export function placeHeadings(headings, pages) {
  const wanted = new Map(headings.map((one) => [`${one.section}:${one.paragraph}`, null]));
  for (const [ordinal, { letters, pixelHeight }] of pages.entries())
    for (const { section, paragraph, matrix } of letters ?? []) {
      const key = `${section}:${paragraph}`,
        top = matrix[5];
      if (wanted.get(key) === null && top >= 0 && top < pixelHeight)
        wanted.set(key, { ordinal, top: top / pixelHeight });
    }
  return headings.flatMap((one) => {
    const place = wanted.get(`${one.section}:${one.paragraph}`);
    return place ? [{ ...one, ...place }] : [];
  });
}

const title = (text) =>
  `<FEFF${Array.from(text.split(''), (unit) => unit.charCodeAt(0).toString(16).padStart(4, '0'))
    .join('')
    .toUpperCase()}>`;

/**
 * The objects of the outline: the root as `first`, then one for each heading. A heading belongs to
 * the last one before it that is less deep.
 */
export function outlineObjects(places, first, { pageId, height }) {
  const root = { level: 0, children: [] },
    open = [root];
  const nodes = places.map((place, index) => {
    const node = { ...place, id: first + 1 + index, children: [] };
    while (open.at(-1).level >= node.level) open.pop();
    node.parent = open.at(-1);
    node.at = node.parent.children.push(node) - 1;
    open.push(node);
    return node;
  });
  root.id = first;
  const family = ({ children }) =>
    children.length
      ? ` /First ${children[0].id} 0 R /Last ${children.at(-1).id} 0 R /Count ${children.length}`
      : '';
  return [
    `<< /Type /Outlines${family(root)} >>`,
    ...nodes.map((node) => {
      const { children } = node.parent,
        before = children[node.at - 1],
        after = children[node.at + 1];
      return (
        `<< /Title ${title(node.title)} /Parent ${node.parent.id} 0 R` +
        (before ? ` /Prev ${before.id} 0 R` : '') +
        (after ? ` /Next ${after.id} 0 R` : '') +
        // Deeper ones are folded at first.
        family(node).replace('/Count ', '/Count -') +
        ` /Dest [${pageId(node.ordinal)} 0 R /XYZ 0 ${(height(node.ordinal) * (1 - node.top)).toFixed(2)} 0] >>`
      );
    }),
  ];
}
