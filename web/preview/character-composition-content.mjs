import { compositionFrames } from '../../js/character-composition-wire.mjs';
import { sourceDisplayPosition } from './text-offsets.mjs';

/**
 * Gives a paragraph the overlapping and framed characters that stand in its text. A character that
 * cannot be read or placed stays the plain mark of an unknown control.
 */
export function attachCharacterCompositions(editor, content) {
  if (typeof editor?.characterCompositions !== 'function') return content;
  const paragraphs = new Map(
    content.paragraphs.map((row) => [`${row.section}:${row.paragraph}`, row]),
  );
  for (const section of new Set(content.paragraphs.map((row) => row.section)))
    for (const row of readCompositions(editor, section)) {
      const hwpx = row.anchor_unit !== undefined,
        paragraph = paragraphs.get(`${section}:${hwpx ? row.paragraph - 1 : row.paragraph}`);
      if (!paragraph || paragraph.clipped) continue;
      const unit = hwpx ? row.anchor_unit : displayUnit(row.current_unit, paragraph);
      if (paragraph.text[unit] !== '\ufffc' || compositionAt(paragraph, unit)) continue;
      (paragraph.compositions ??= []).push({
        unit,
        text: row.text,
        frame: typeof row.frame === 'string' ? row.frame : (compositionFrames[row.frame] ?? 'CHAR'),
        sizeSteps: row.size_steps,
        overlap: row.overlap,
      });
    }
  return content;
}

export function displayUnit(unit, paragraph) {
  try {
    return sourceDisplayPosition(unit, paragraph.sourceOffsets, paragraph.text.length);
  } catch {
    return -1;
  }
}

function readCompositions(editor, section) {
  try {
    return editor.characterCompositions(section);
  } catch {
    return [];
  }
}

export const compositionAt = (paragraph, unit) =>
  paragraph?.compositions?.find((item) => item.unit === unit) ?? null;
