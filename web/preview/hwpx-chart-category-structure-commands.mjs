import { checkedChartCategoryChange } from '../../js/hwpx-chart-category-structure.mjs';
import { checkedChartSeriesStructureTarget } from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartCategoryStructureCommands(current, available) {
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartCategoryStructureUnavailable');
    return editor;
  }
  function owned(editor, key) {
    if (held?.editor !== editor || held.capture.leaseKey !== key)
      throw Error('StaleChartSeriesCapture');
    return held;
  }
  function discard(editor, key) {
    try {
      editor.releaseChartCategoryStructure(key);
    } catch {
      // Native can already have retired the lease.
    }
  }
  return {
    reset() {
      held = undefined;
    },
    capture(input) {
      const editor = requireEditor();
      const target = checkedChartSeriesStructureTarget(input);
      const captureRevision = editor.historyRevision();
      if (held?.editor === editor) discard(editor, held.capture.leaseKey);
      held = undefined;
      const capture = editor.captureChartCategoryStructure(target);
      held = { editor, capture, captureRevision };
      return { capture, captureRevision };
    },
    apply(key, input) {
      const editor = requireEditor();
      const { capture, captureRevision } = owned(editor, key);
      if (captureRevision !== editor.historyRevision()) {
        held = undefined;
        discard(editor, key);
        throw Error('StaleChartSeriesCapture');
      }
      const change = checkedChartCategoryChange(input, capture);
      held = undefined;
      try {
        return editor.applyChartCategoryStructure(key, change);
      } catch (error) {
        discard(editor, key);
        throw error;
      }
    },
    release(key) {
      const editor = requireEditor();
      owned(editor, key);
      held = undefined;
      editor.releaseChartCategoryStructure(key);
    },
  };
}
