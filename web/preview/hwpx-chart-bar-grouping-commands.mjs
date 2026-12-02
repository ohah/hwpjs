import { checkedChartBarGroupingChange } from '../../js/hwpx-chart-bar-grouping.mjs';
import { checkedChartSeriesStructureTarget } from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartBarGroupingCommands(current, available) {
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartBarGroupingUnavailable');
    return editor;
  }
  function owned(editor, key) {
    if (held?.editor !== editor || held.capture.leaseKey !== key)
      throw Error('StaleChartBarGroupingCapture');
    return held;
  }
  function discard(editor, key) {
    try {
      editor.releaseChartBarGrouping(key);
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
      const capture = editor.captureChartBarGrouping(target);
      held = { editor, capture, captureRevision };
      return { capture, captureRevision };
    },
    apply(key, input) {
      const editor = requireEditor();
      const { capture, captureRevision } = owned(editor, key);
      if (captureRevision !== editor.historyRevision()) {
        held = undefined;
        discard(editor, key);
        throw Error('StaleChartBarGroupingCapture');
      }
      const change = checkedChartBarGroupingChange(input, capture);
      held = undefined;
      try {
        return editor.applyChartBarGrouping(key, change);
      } catch (error) {
        discard(editor, key);
        throw error;
      }
    },
    release(key) {
      const editor = requireEditor();
      owned(editor, key);
      held = undefined;
      editor.releaseChartBarGrouping(key);
    },
  };
}
