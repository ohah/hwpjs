import {
  checkedChartSeriesStructureTarget,
  checkedChartSeriesPlotTarget,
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
  function requirePlot(editor) {
    if (editor.chartSeriesPlotVersion?.() !== 1) throw Error('ChartSeriesPlotUnavailable');
  }
  function capture(editor, selected, plotScoped) {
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
    const result = plotScoped
      ? editor.captureChartSeriesPlot(selected)
      : editor.captureChartSeriesStructure(selected);
    retained = { editor, revision, key: result.leaseKey, plotScoped };
    return { capture: result, captureRevision: revision };
  }
  return {
    reset() {
      // A document load/disposal closes the owning Native editor.
      retained = undefined;
    },
    capture(target) {
      return capture(requireEditor(), checkedChartSeriesStructureTarget(target), false);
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
      return capture(editor, checkedChartSeriesPlotTarget(target), true);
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
        if (capture.plotScoped) requirePlot(editor);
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
