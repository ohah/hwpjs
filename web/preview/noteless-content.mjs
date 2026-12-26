// The lists of a document that can stand in the text of a note, and what names one of their rows.
const OWNED = [
  ['tables', 'hostParagraph'],
  ['drawings', 'hostParagraph'],
  ['pictures', 'paragraph'],
  ['lines', 'paragraph'],
  ['containers', 'hostParagraph'],
  ['rectangles', 'hostParagraph'],
  ['curveTextSources', 'hostParagraph'],
  ['groupCurves', 'hostParagraph'],
  ['createdTables', 'hostParagraph'],
];

/** The document without the text of its notes. The marks that name them keep their places. */
export function notelessContent(content, notes, noteParagraphs) {
  const inNote = (section, paragraph) => noteParagraphs.has(`${section}:${paragraph}`);
  const kept = (rows, host) => rows?.filter((row) => !inNote(row.section, row[host]));
  return {
    ...content,
    ...Object.fromEntries(
      OWNED.filter(([list]) => content[list]).map(([list, host]) => [
        list,
        kept(content[list], host),
      ]),
    ),
    paragraphs: kept(content.paragraphs, 'paragraph'),
    paragraphFlows: kept(content.paragraphFlows, 'paragraph'),
    inlineObjectAnchors: [
      ...(content.inlineObjectAnchors ?? []),
      ...notes.map((note) => ({
        section: note.section,
        paragraph: note.hostParagraph,
        anchorUnit: note.anchorUnit,
        node: note.numberNode,
      })),
    ],
  };
}
