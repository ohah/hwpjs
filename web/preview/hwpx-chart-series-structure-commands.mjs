import {
  checkedChartSeriesStructureTarget,
  checkedChartSeriesStructureChange,
} from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartSeriesStructureCommands(current, available) {
  let retained;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartSeriesStructureUnavailable');
    return editor;
  }
  function take(editor, key) {
    if (!retained || retained.editor !== editor || retained.key !== key)
      throw Error('StaleChartSeriesCapture');
    const capture = retained;
    retained = undefined;
    return capture;
  }
  return {
    reset() {
      // A document load/disposal closes the owning Native editor.
      retained = undefined;
    },
    capture(target) {
      const editor = requireEditor();
      const selected = checkedChartSeriesStructureTarget(target);
      const revision = editor.historyRevision();
      retained = undefined;
      const result = editor.captureChartSeriesStructure(selected);
      retained = { editor, revision, key: result.leaseKey };
      return { capture: result, captureRevision: revision };
    },
    apply(key, input) {
      const editor = requireEditor();
      const change = checkedChartSeriesStructureChange(input);
      const revision = editor.historyRevision();
      const capture = take(editor, key);
      if (capture.revision !== revision) {
        try {
          editor.releaseChartSeriesStructure(key);
        } catch {
          /* Native may already have retired it. */
        }
        throw Error('StaleChartSeriesCapture');
      }
      try {
        return editor.applyChartSeriesStructure(key, change);
      } catch (error) {
        // The SDK throws before invocation only when argument handling/allocation fails.
        try {
          editor.releaseChartSeriesStructure(key);
        } catch {
          /* Preserve the original error. */
        }
        throw error;
      }
    },
    release(key) {
      const editor = requireEditor();
      take(editor, key);
      editor.releaseChartSeriesStructure(key);
    },
  };
}
