/** Current native diagnostics never grant effect-edit capability. */
export function attachCharacterEffects(editor, content) {
  content.characterEffects = null;
  content.characterEffectsError = null;
  if (typeof editor?.characterEffects === 'function') {
    try {
      content.characterEffects = editor.characterEffects();
    } catch (error) {
      content.characterEffectsError = error?.message ?? 'CharacterEffectsUnavailable';
    }
  }
  // A mark at every letter is only drawn, so one that cannot be read is left out.
  try {
    const marks = editor?.characterEmphasisMarks?.();
    if (marks?.length) content.characterEmphasisMarks = marks;
  } catch {
    /* The letters are shown without it. */
  }
  return content;
}
