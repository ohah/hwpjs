import { displayUnit } from './character-composition-content.mjs';

// The order in which HWP5 numbers what HWPX names.
const positions = ['TOP', 'BOTTOM', 'CENTER'];
const alignments = ['JUSTIFY', 'LEFT', 'RIGHT', 'CENTER', 'DISTRIBUTE', 'DISTRIBUTE_SPACE'];

/** Gives a paragraph the words with small letters that stand in its text, as HWPX has them. */
export function attachHwp5Dutmal(editor, content) {
  if (typeof editor?.rubySources !== 'function') return content;
  const paragraphs = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row]),
  );
  for (const section of new Set(content.paragraphs.map((row) => row.section)))
    for (const row of read(editor, section)) {
      const paragraph = paragraphs.get(`${section}:${row.paragraph}`);
      if (!paragraph || paragraph.clipped) continue;
      const unit = displayUnit(row.current_unit, paragraph);
      if (paragraph.text[unit] !== '\ufffc') continue;
      const rows = (paragraph.dutmal ??= []);
      if (rows.some((other) => other.unit === unit)) continue;
      rows.push({
        node: row.control_node,
        unit,
        mainText: row.main_text,
        subText: row.sub_text,
        sourceAttributes: {
          pos_type: positions[row.position] ?? null,
          sz_ratio: String(row.size_ratio),
          alignment: alignments[row.alignment] ?? null,
        },
      });
    }
  return content;
}
function read(editor, section) {
  try {
    return editor.rubySources(section);
  } catch {
    return [];
  }
}
