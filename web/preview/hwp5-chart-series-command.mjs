const prefix = 'hwp5-chart-series-';

/** Runtime IDs remain local to a single live SDK editor and are never Native lease keys. */
export function createHwp5ChartSeriesCommands(getEditor, writable) {
  let sequence = 0;
  let discovery;
  let capture;
  const available = () => writable() && getEditor()?.hwp5ChartSeriesStructureVersion?.() === 1;
  function release(owned) {
    if (owned && owned.editor === getEditor()) owned.editor.releaseHwp5ChartSeries(owned.capture);
  }
  return {
    available,
    handle(message) {
      const editor = getEditor();
      if (message.kind === prefix + 'release') {
        if (capture?.key === message.key && capture.editor === editor) {
          const owned = capture;
          capture = undefined;
          release(owned);
        }
        return { kind: message.kind };
      }
      if (!available()) throw Error('Hwp5ChartSeriesStructureUnavailable');
      if (message.kind === prefix + 'discover') {
        discovery = undefined;
        const value = editor.discoverHwp5ChartSeries(message.section, message.controlNode);
        const key = String(++sequence);
        discovery = { key, value, editor };
        return { kind: message.kind, key, discovery: value };
      }
      if (
        message.kind !== prefix + 'capture' ||
        discovery?.key !== message.key ||
        discovery.editor !== editor
      )
        throw Error('StaleChartSeriesDiscovery');
      const plot = discovery.value.plots.find((entry) => entry.plotNode === message.plotNode);
      if (!plot) throw Error('InvalidHwp5ChartSeriesPlot');
      const prior = capture;
      capture = undefined;
      release(prior);
      const value = editor.captureHwp5ChartSeries(discovery.value, plot);
      const key = String(++sequence);
      capture = { key, editor, capture: value };
      return { kind: message.kind, key, capture: value };
    },
    apply(message) {
      if (!available()) throw Error('Hwp5ChartSeriesStructureUnavailable');
      const owned = capture;
      if (
        owned?.key !== message.key ||
        owned.editor !== getEditor() ||
        !owned.editor.isHwp5ChartSeriesCurrent(owned.capture)
      )
        throw Error('StaleChartSeriesCapture');
      discovery = capture = undefined;
      return owned.editor.editHwp5ChartSeries(owned.capture, message.change);
    },
  };
}
