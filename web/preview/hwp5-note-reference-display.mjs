import { storedAutomaticNumberText } from './automatic-number-text.mjs';

// Some notes contain only literal text or an empty paragraph. A stored
// decimal reference can still be displayed without creating an atno owner.
function storedFootnote(content, note, bodies) {
  const source = note.source;
  if (
    note.kind !== 'footnote' ||
    source?.kind !== note.kind ||
    source.control_node !== note.controlNode ||
    source.list_node !== note.listNode ||
    source.paragraph !== note.hostParagraph ||
    source.paragraph_count !== bodies.length ||
    !bodies.length ||
    bodies.some((body) => !body || body.clipped || body.automaticNumberPrefixes?.length) ||
    content.automaticNumberErrors?.some((e) => e.section === note.section) ||
    !Number.isInteger(source.number) ||
    source.number < 1 ||
    source.number > 0xffff ||
    source.number_shape !== 0 ||
    source.prefix !== 0 ||
    source.suffix !== 41
  )
    return null;
  const shapes = (content.hwp5NoteShapes ?? [])
    .filter((entry) => entry.section === note.section)
    .flatMap((entry) => entry.shapes.filter((shape) => shape.kind === note.kind));
  if (
    shapes.length !== 1 ||
    shapes[0].flags !== 0 ||
    shapes[0].user_char !== 0 ||
    shapes[0].prefix !== source.prefix ||
    shapes[0].suffix !== source.suffix
  )
    return null;
  return {
    values: { type_known: true, num: source.number },
    format: { type_known: true, raw: ['DIGIT', '', '', ')'], supscript: false },
  };
}

// Reuse an agreed direct-body atno display; never interpret opaque note bytes.
export function attachHwp5NoteReferenceDisplay(content) {
  const paragraphs = new Map(content.paragraphs.map((p) => [`${p.section}:${p.paragraph}`, p]));
  const owners = new Set(),
    ambiguous = new Set();
  for (const note of content.hwp5Notes ?? []) {
    const key = `${note.section}:${note.controlNode}`;
    if (owners.has(key)) ambiguous.add(key);
    owners.add(key);
  }
  for (const note of content.hwp5Notes ?? []) {
    const host = paragraphs.get(`${note.section}:${note.hostParagraph}`);
    if (
      !host ||
      host.text[note.anchorUnit] !== '\ufffc' ||
      host.automaticNumbers?.some((row) => row.unit === note.anchorUnit)
    )
      continue;
    const bodies = note.paragraphs.map((id) => paragraphs.get(`${note.section}:${id}`));
    const candidates = bodies.flatMap((body) => body?.automaticNumbers ?? []);
    if (!candidates.length) {
      if (ambiguous.has(`${note.section}:${note.controlNode}`)) continue;
      const source = storedFootnote(content, note, bodies);
      if (source) {
        host.automaticNumbers ??= [];
        host.automaticNumbers.push({
          unit: note.anchorUnit,
          kind: 'hwp5-note-reference',
          noteNode: note.controlNode,
          numberNodes: [],
          source,
        });
      }
      continue;
    }
    const number = candidates[0],
      expectedKind = note.kind === 'footnote' ? 1 : note.kind === 'endnote' ? 2 : null;
    if (
      expectedKind === null ||
      candidates.some(
        (candidate) =>
          candidate.hwp5Source?.kind !== expectedKind ||
          storedAutomaticNumberText(candidate.source) === null ||
          candidate.source.values.num !== number.source?.values.num ||
          candidate.source.format.supscript !== number.source?.format.supscript ||
          JSON.stringify(candidate.source.format.raw) !== JSON.stringify(number.source?.format.raw),
      )
    )
      continue;
    host.automaticNumbers ??= [];
    host.automaticNumbers.push({
      unit: note.anchorUnit,
      kind: 'hwp5-note-reference',
      noteNode: note.controlNode,
      numberNode: number.numberNode,
      numberNodes: candidates.map((candidate) => candidate.numberNode),
      source: number.source,
    });
  }
  return content;
}
