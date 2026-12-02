const prefix = 'hwp5-chart-category-';

export function createHwp5ChartCategoryCommands(getEditor, writable) {
  let sequence = 0n;
  let retained;
  const available = () => writable() && getEditor()?.hwp5ChartCategoryStructureVersion?.() === 1;
  return {
    available,
    reset() {
      retained = undefined; // Replaced Native editor owns disposal.
    },
    handle(message) {
      const editor = getEditor();
      if (message.kind === prefix + 'release') {
        if (retained?.key === message.key && retained.editor === editor) {
          const { capture } = retained;
          retained = undefined;
          editor.releaseHwp5ChartCategories(capture);
        }
        return { kind: message.kind };
      }
      if (!available() || message.kind !== prefix + 'capture')
        throw Error('Hwp5ChartCategoryStructureUnavailable');
      retained = undefined;
      const { section, controlNode } = message;
      const capture = editor.captureHwp5ChartCategories(section, controlNode);
      const key = String(++sequence);
      retained = { key, editor, capture };
      return {
        kind: message.kind,
        section,
        controlNode,
        key,
        capture,
        historyRevision: editor.historyRevision(),
      };
    },
    async apply(message) {
      const owned = retained;
      if (
        !available() ||
        owned?.key !== message.key ||
        owned.editor !== getEditor() ||
        !owned.editor.isHwp5ChartCategoriesCurrent(owned.capture)
      )
        throw Error('StaleChartCategoryCapture');
      retained = undefined;
      try {
        return await owned.editor.editHwp5ChartCategories(owned.capture, message.change);
      } catch (error) {
        try {
          owned.editor.releaseHwp5ChartCategories(owned.capture);
        } catch {
          /* Preserve original refusal. */
        }
        throw error;
      }
    },
  };
}
