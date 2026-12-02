import { checkedChartKindChange } from '../../js/hwpx-chart-kind.mjs';
import { checkedChartSeriesStructureTarget } from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartKindCommands(current, available) {
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartKindUnavailable');
    return editor;
  }
  function owned(editor, key) {
    if (held?.editor !== editor || held.capture.leaseKey !== key)
      throw Error('StaleChartKindCapture');
    return held;
  }
  function discard(editor, key) {
    try {
      editor.releaseChartKind(key);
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
      const capture = editor.captureChartKind(target);
      held = { editor, capture, captureRevision };
      return { capture, captureRevision };
    },
    apply(key, input) {
      const editor = requireEditor();
      const { capture, captureRevision } = owned(editor, key);
      if (captureRevision !== editor.historyRevision()) {
        held = undefined;
        discard(editor, key);
        throw Error('StaleChartKindCapture');
      }
      const change = checkedChartKindChange(input, capture);
      held = undefined;
      try {
        return editor.applyChartKind(key, change);
      } catch (error) {
        discard(editor, key);
        throw error;
      }
    },
    release(key) {
      const editor = requireEditor();
      owned(editor, key);
      held = undefined;
      editor.releaseChartKind(key);
    },
  };
}
