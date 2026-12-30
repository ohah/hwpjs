import { hasStoredAdvance } from './stored-body-advances.mjs';

// Only plain paragraphs in a complete single-column body can borrow their line again.
// Keep the opening measurements separate from the editable document and its history.
const opening = new WeakMap();
const describe = (paragraph) =>
  JSON.stringify([paragraph.paraShapeId, paragraph.paragraphShape, paragraph.characterRanges]);

export function withOpeningLines(editor, content, fresh) {
  if (!editor || content?.format !== 'hwpx') return;
  if (fresh) opening.delete(editor);
  const { paragraphs, paragraphFlows: flows } = content;
  if (
    content.window ||
    content.limited ||
    content.pageSettings?.length !== 1 ||
    !flows?.length ||
    paragraphs?.length !== flows.length ||
    !flows.every(
      (flow, i) =>
        flow.top_level &&
        flow.single_column &&
        flow.host === 'body' &&
        flow.section === paragraphs[i].section &&
        flow.paragraph === paragraphs[i].paragraph,
    )
  )
    return;
  const prior = opening.get(editor);
  if (!prior) {
    const retained = (flow, i) =>
      hasStoredAdvance(flow.stored_single_line, paragraphs[i].paragraphShape);
    if (!flows.some(retained)) return;
    opening.set(editor, {
      characters: JSON.stringify(content.characterShapes),
      pages: JSON.stringify(content.pageSettings),
      rows: flows.map(
        (flow, i) =>
          retained(flow, i) && {
            source: flow.source_node,
            text: paragraphs[i].text,
            shape: describe(paragraphs[i]),
            line: { ...flow.stored_single_line },
          },
      ),
    });
    return;
  }
  if (
    prior.rows.length !== flows.length ||
    prior.pages !== JSON.stringify(content.pageSettings) ||
    prior.characters !== JSON.stringify(content.characterShapes)
  )
    return;
  content.paragraphFlows = flows.map((flow, i) => {
    const row = prior.rows[i];
    if (
      !row ||
      flow.stored_single_line ||
      row.source !== flow.source_node ||
      row.text !== paragraphs[i].text ||
      row.shape !== describe(paragraphs[i])
    )
      return flow;
    return { ...flow, stored_single_line: { ...row.line } };
  });
}
