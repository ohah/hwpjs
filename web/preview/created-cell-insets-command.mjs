export function createCreatedCellInsetsCommands(getEditor, available) {
  let retained;
  let serial = 0;

  return {
    reset() {
      retained = undefined;
    },
    read(address) {
      if (!available()) throw Error('CreatedCellInsetsUnavailable');
      retained = undefined;
      const editor = getEditor();
      const capture = editor.observeCreatedCellInsets(address);
      const key = String(++serial);
      retained = { key, editor, capture };
      return { key, capture, historyRevision: editor.historyRevision() };
    },
    apply(key, patch) {
      const owned = retained;
      if (!available() || !owned || owned.editor !== getEditor() || owned.key !== key)
        throw Error('StaleCreatedCellInsets');
      retained = undefined;
      return owned.editor.editCreatedCellInsets(owned.capture, patch);
    },
  };
}
