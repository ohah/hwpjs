import { checkedChartKind3DChange } from '../../js/hwpx-chart-kind-3d.mjs';
import { checkedChartSeriesStructureTarget } from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartKind3DCommands(current, available) {
  let held;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartKind3DUnavailable');
    return editor;
  }
  function owned(editor, key) {
    if (held?.editor !== editor || held.capture.leaseKey !== key)
      throw Error('StaleChartKind3DCapture');
    return held;
  }
  function discard(editor, key) {
    try {
      editor.releaseChartKind3D(key);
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
      const capture = editor.captureChartKind3D(target);
      held = { editor, capture, captureRevision };
      return { capture, captureRevision };
    },
    apply(key, input) {
      const editor = requireEditor();
      const { capture, captureRevision } = owned(editor, key);
      if (captureRevision !== editor.historyRevision()) {
        held = undefined;
        discard(editor, key);
        throw Error('StaleChartKind3DCapture');
      }
      const change = checkedChartKind3DChange(input, capture);
      held = undefined;
      try {
        return editor.applyChartKind3D(key, change);
      } catch (error) {
        discard(editor, key);
        throw error;
      }
    },
    release(key) {
      const editor = requireEditor();
      owned(editor, key);
      held = undefined;
      editor.releaseChartKind3D(key);
    },
  };
}
