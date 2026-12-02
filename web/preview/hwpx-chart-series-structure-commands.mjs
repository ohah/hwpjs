import {
  checkedChartSeriesStructureTarget,
  checkedChartSeriesPlotTarget,
  checkedChartSeriesStructureChange,
  checkedChartSeriesXYChange,
} from '../../js/hwpx-chart-series-structure.mjs';

export function createHwpxChartSeriesStructureCommands(current, available) {
  let retained;
  function requireEditor() {
    const editor = current();
    if (!editor || !available()) throw Error('ChartSeriesStructureUnavailable');
    return editor;
  }
  function owned(editor, key) {
    if (!retained || retained.editor !== editor || retained.key !== key)
      throw Error('StaleChartSeriesCapture');
    return retained;
  }
  function requirePlot(editor) {
    if (editor.chartSeriesPlotVersion?.() !== 1) throw Error('ChartSeriesPlotUnavailable');
  }
  function requireXY(editor) {
    if (editor.chartSeriesStructureXYVersion?.() !== 1)
      throw Error('ChartSeriesStructureXYUnavailable');
  }
  function capture(editor, selected, mode) {
    const revision = editor.historyRevision();
    if (retained?.editor === editor) {
      const { key } = retained;
      retained = undefined;
      try {
        editor.releaseChartSeriesStructure(key);
      } catch {
        /* May already be stale. */
      }
    }
    const result =
      mode === 'xy'
        ? editor.captureChartSeriesStructureXY(selected)
        : mode === 'plot'
          ? editor.captureChartSeriesPlot(selected)
          : editor.captureChartSeriesStructure(selected);
    retained = {
      editor,
      revision,
      key: result.leaseKey,
      mode,
      ...(mode === 'xy' ? { observed: result } : {}),
    };
    return { capture: result, captureRevision: revision };
  }
  return {
    reset() {
      // A document load/disposal closes the owning Native editor.
      retained = undefined;
    },
    capture(target) {
      return capture(requireEditor(), checkedChartSeriesStructureTarget(target), 'categorical');
    },
    captureXY(target) {
      const editor = requireEditor();
      requireXY(editor);
      return capture(editor, checkedChartSeriesStructureTarget(target), 'xy');
    },
    discoverPlots(target) {
      const editor = requireEditor();
      requirePlot(editor);
      return {
        discovery: editor.discoverChartSeriesPlots(checkedChartSeriesStructureTarget(target)),
      };
    },
    capturePlot(target) {
      const editor = requireEditor();
      requirePlot(editor);
      return capture(editor, checkedChartSeriesPlotTarget(target), 'plot');
    },
    apply(key, input) {
      const editor = requireEditor();
      const revision = editor.historyRevision();
      const capture = owned(editor, key);
      const change =
        capture.mode === 'xy'
          ? checkedChartSeriesXYChange(input, capture.observed)
          : checkedChartSeriesStructureChange(input);
      retained = undefined;
      if (capture.revision !== revision) {
        try {
          editor.releaseChartSeriesStructure(key);
        } catch {
          /* Native may already have retired it. */
        }
        throw Error('StaleChartSeriesCapture');
      }
      try {
        if (capture.mode === 'plot') requirePlot(editor);
        if (capture.mode === 'xy') requireXY(editor);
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
      owned(editor, key);
      retained = undefined;
      editor.releaseChartSeriesStructure(key);
    },
  };
}
