/** Optional current diagnostics, independent of editing authority. */
export function attachCharacterShadows(editor, content) {
  content.characterShadows = null;
  content.characterShadowsError = null;
  if (typeof editor?.characterShadows === 'function') {
    try {
      content.characterShadows = editor.characterShadows();
    } catch (error) {
      content.characterShadowsError = error?.message ?? 'CharacterShadowsUnavailable';
    }
  }
  return content;
}
