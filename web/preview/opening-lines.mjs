import { hasStoredAdvance } from './stored-body-advances.mjs';

// Opening measurements belong to their original paragraphs. A worker can reuse a
// frozen flow after typing or renumber it on a split. Such a copy is not a fresh
// measurement, even when it still has the stored_single_line property.
const opening = new WeakMap();
const describe = (paragraph) =>
  JSON.stringify([paragraph.paraShapeId, paragraph.paragraphShape, paragraph.characterRanges]);

const pageSource = (content) =>
  content.format === 'hwp5' ? content.pageSources : content.pageSettings;
const layoutSource = (content) => JSON.stringify([pageSource(content), content.columnSources]);
function eligible(content, flows, paragraphs) {
  const binary = content.format === 'hwp5';
  return (
    !content.window &&
    !content.limited &&
    pageSource(content)?.length === 1 &&
    (!binary ||
      (content.columnSources?.length > 0 &&
        content.columnSources.every((source) => source.count === 1))) &&
    paragraphs?.length === flows.length &&
    flows.every(
      (flow, i) =>
        flow.top_level &&
        (binary ? flow.generated === false : flow.single_column) &&
        flow.host === 'body' &&
        flow.section === paragraphs[i].section &&
        flow.paragraph === paragraphs[i].paragraph,
    )
  );
}

export function withOpeningLines(editor, content, fresh) {
  if (!editor || !['hwpx', 'hwp5'].includes(content?.format)) return;
  if (fresh) opening.delete(editor);
  const key = content.format === 'hwp5' ? 'currentParagraphFlows' : 'paragraphFlows';
  const { paragraphs, [key]: flows } = content;
  if (!flows?.length) return;
  let prior = opening.get(editor);
  if (!prior && !flows.some((flow) => flow.stored_single_line)) return;
  const plain = eligible(content, flows, paragraphs);
  if (!prior && plain) {
    const rows = flows.map((flow, i) => {
      const p = paragraphs[i];
      return (
        hasStoredAdvance(flow.stored_single_line, p.paragraphShape) && {
          source: flow.source_node,
          text: p.text,
          shape: describe(p),
          line: { ...flow.stored_single_line },
        }
      );
    });
    if (rows.some(Boolean)) {
      prior = {
        characters: JSON.stringify(content.characterShapes),
        pages: layoutSource(content),
        rows,
      };
      opening.set(editor, prior);
    }
  }
  const match =
    plain &&
    prior &&
    prior.rows.length === flows.length &&
    prior.pages === layoutSource(content) &&
    prior.characters === JSON.stringify(content.characterShapes);
  let next;
  for (const [i, flow] of flows.entries()) {
    const original = match && prior.rows[i];
    const keep =
      original &&
      (content.format !== 'hwp5' || !!flow.stored_single_line) &&
      original.source === flow.source_node &&
      original.text === paragraphs[i].text &&
      original.shape === describe(paragraphs[i]);
    const line = flow.stored_single_line;
    if (
      keep
        ? line &&
          line.height === original.line.height &&
          line.spacing === original.line.spacing &&
          line.width === original.line.width
        : !line
    )
      continue;
    next ??= flows.slice();
    const copy = { ...flow };
    if (keep) copy.stored_single_line = { ...original.line };
    else delete copy.stored_single_line;
    next[i] = copy;
  }
  if (next) content[key] = next;
}
