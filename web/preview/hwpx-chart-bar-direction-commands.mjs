import { checkedChartBarDirectionChange } from '../../js/hwpx-chart-bar-direction.mjs';
import { checkedChartSeriesStructureTarget } from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartBarDirectionCommands(current, available) {
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartBarDirectionUnavailable');
    return editor;
  }
  function owned(editor, key) {
    if (held?.editor !== editor || held.capture.leaseKey !== key)
      throw Error('StaleChartBarDirectionCapture');
    return held;
  }
  function discard(editor, key) {
    try {
      editor.releaseChartBarDirection(key);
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
      const capture = editor.captureChartBarDirection(target);
      held = { editor, capture, captureRevision };
      return { capture, captureRevision };
    },
    apply(key, input) {
      const editor = requireEditor();
      const { capture, captureRevision } = owned(editor, key);
      if (captureRevision !== editor.historyRevision()) {
        held = undefined;
        discard(editor, key);
        throw Error('StaleChartBarDirectionCapture');
      }
      const change = checkedChartBarDirectionChange(input, capture);
      held = undefined;
      try {
        return editor.applyChartBarDirection(key, change);
      } catch (error) {
        discard(editor, key);
        throw error;
      }
    },
    release(key) {
      const editor = requireEditor();
      owned(editor, key);
      held = undefined;
      editor.releaseChartBarDirection(key);
    },
  };
}
