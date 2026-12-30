import { storedAutomaticNumberText } from './automatic-number-text.mjs';
import { layoutPageSections } from './page-section-layout.mjs';
import { layoutNoteBodyPages } from './note-body-page-layout.mjs';
import { contentNotePagePolicy } from './content-note-page-policy.mjs';
import { pageParagraphCoverage } from './page-paragraph-coverage.mjs';

const unavailable = (error = 'UnsupportedNotePageContent') => ({ state: 'unavailable', error });

// A section-local node number cannot identify a marker in a different section.
function hasBoundMarkers(content) {
  const paragraphs = new Map(content.paragraphs.map((p) => [p.section + ':' + p.paragraph, p]));
  return (
    content.hwp5Notes?.length &&
    content.hwp5Notes.every((note) => {
      const paragraph = (id) => paragraphs.get(note.section + ':' + id);
      const markers = paragraph(note.hostParagraph)?.automaticNumbers?.filter(
        (n) => n.unit === note.anchorUnit,
      );
      const ref = markers?.[0];
      if (
        markers?.length !== 1 ||
        ref.kind !== 'hwp5-note-reference' ||
        ref.noteNode !== note.controlNode
      )
        return false;
      const numbers = note.paragraphs.flatMap((id) => paragraph(id)?.automaticNumbers ?? []);
      const text = storedAutomaticNumberText(ref.source);
      return (
        text &&
        numbers.length === 1 &&
        numbers[0].numberNode === ref.numberNode &&
        numbers[0].hwp5Source?.kind === (note.kind === 'endnote' ? 2 : 1) &&
        storedAutomaticNumberText(numbers[0].source) === text
      );
    })
  );
}

function onPages(items, pages) {
  const groups = pages.map(() => []);
  for (const item of items) groups[item.pageOrdinal].push(item);
  return groups;
}

// Each section verifies its own note references and reserves its own footnotes.
// Only a plain, contiguous document-end block can move to another physical page.
export function layoutDocumentEndnoteSections(content, measure, maxRows) {
  if (
    content.format !== 'hwp5' ||
    content.limited ||
    content.hwp5NoteErrors?.length ||
    content.hwp5NoteShapeErrors?.length ||
    content.paragraphs.some((p) => p.equations?.length) ||
    ['checkBoxes', 'hwp5Forms', 'rectangles', 'chartTargets', 'oles', 'polygons'].some(
      (k) => content[k]?.length,
    )
  )
    return unavailable();
  // Only the last section lays out the physical page that will receive all endnotes.
  const finalSection = content.pageSettings.reduce(
    (max, setting) => Math.max(max, setting?.section_ordinal),
    -1,
  );
  const sections = layoutPageSections(content, measure, maxRows, (part, widthOf, limit) =>
    layoutNoteBodyPages(part, widthOf, limit, {
      collectEndnotes: part.pageSettings[0].section_ordinal !== finalSection,
    }),
  );
  if (sections.state !== 'paginated') return sections;
  if (
    sections.limited ||
    sections.pages.length > content.pageSettings.length + 1 ||
    !hasBoundMarkers(content)
  )
    return unavailable();
  const last = sections.pages.at(-1);
  const separate = sections.pages.length === content.pageSettings.length + 1;
  const bodyLast = separate ? sections.pages.at(-2) : last;
  if (bodyLast.section !== finalSection) return unavailable();
  const policy = contentNotePagePolicy(content, last.section, 'endnote');
  if (
    policy.state !== 'selected' ||
    policy.placement !== 'END_OF_DOCUMENT' ||
    policy.betweenNotes !== 0 ||
    policy.beneathText !== false ||
    policy.separator?.type !== 'SOLID'
  )
    return unavailable();
  const localRows = onPages(sections.rows, sections.pages);
  const localRules = onPages(sections.noteSeparators ?? [], sections.pages);
  const rows = [],
    noteSeparators = [],
    endnotes = [];
  let firstGap, lastGap, limit;
  for (const page of sections.pages) {
    const end = contentNotePagePolicy(content, page.section, 'endnote');
    const foot = contentNotePagePolicy(content, page.section, 'footnote');
    if (
      page.columns.length !== 1 ||
      page.page.width !== last.page.width ||
      end.state !== 'selected' ||
      foot.state !== 'selected' ||
      foot.beneathText !== false ||
      ['placement', 'aboveLine', 'belowLine', 'betweenNotes', 'beneathText'].some(
        (k) => end[k] !== policy[k],
      ) ||
      ['type', 'color', 'length', 'width'].some((k) => end.separator?.[k] !== policy.separator[k])
    )
      return unavailable();
    const local = localRows[page.ordinal];
    const gaps = local.filter((r) => r.noteOwnerNode !== undefined);
    const block = local.filter((r) => r.noteKind === 'endnote');
    const rules = localRules[page.ordinal];
    if (separate && page === bodyLast) {
      if (
        gaps.length ||
        block.length ||
        rules.length !== 1 ||
        !local.some((row) => row.noteKind === 'footnote')
      )
        return unavailable();
      rows.push(...local);
      noteSeparators.push(rules[0]);
      continue;
    }
    if (separate && page === last && local.length !== block.length + 1) return unavailable();
    const [gap] = gaps;
    if (
      gaps.length !== 1 ||
      !gap.noteSeparator ||
      gap.kind !== 'gap' ||
      !block.length ||
      gap.noteOwnerNode !== block[0].noteNode ||
      !rules.length ||
      rules[0].x !== gap.x ||
      Math.abs(rules[0].y - gap.y - gap.noteSeparator.offset) > 1e-8 ||
      rules[0].height !== gap.noteSeparator.height
    )
      return unavailable();
    let y = gap.y + gap.height;
    for (const row of block) {
      if (
        row.kind !== 'text' ||
        row.transform ||
        row.pageClip ||
        row.columnOrdinal !== 0 ||
        !Number.isFinite(row.height) ||
        row.height <= 0 ||
        Math.abs(row.y - y) > 1e-8
      )
        return unavailable();
      endnotes.push(row);
      y += row.height;
    }
    firstGap ??= gap;
    const footnotes = local.some((r) => r.noteKind === 'footnote');
    if (rules.length !== (footnotes ? 2 : 1)) return unavailable();
    for (const row of local) {
      if (row === gap || row.noteKind === 'endnote') continue;
      if (row.noteKind !== 'footnote' && row.y + row.height > gap.y + 1e-8) return unavailable();
      rows.push(row);
    }
    if (page === last) {
      lastGap = gap;
      noteSeparators.push(rules[0]);
      limit = footnotes ? rules[1].y - foot.aboveLine : page.page.y + page.page.height;
    }
    if (footnotes) noteSeparators.push(rules[1]);
  }
  // Use the final column's physical geometry while keeping section-local source
  // identities (paragraph, list and note nodes can all repeat between sections).
  let y = lastGap.y;
  for (const row of [firstGap, ...endnotes]) {
    const x = last.page.x + (row.x - row.referenceBoxes.page.x);
    rows.push({ ...row, x, y, pageOrdinal: last.ordinal, referenceBoxes: lastGap.referenceBoxes });
    y += row.height;
  }
  if (!Number.isFinite(limit) || y > limit) return unavailable('DocumentEndnoteAreaOverflow');
  const coverage = pageParagraphCoverage(content.paragraphs, rows);
  if (coverage.state !== 'complete') return coverage;
  rows.sort((a, b) => a.pageOrdinal - b.pageOrdinal || a.y - b.y || a.x - b.x);
  return { ...sections, rows, noteSeparators, pageLayoutMode: 'measured-note-body' };
}
