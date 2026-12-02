import { inlineInsertRecord } from '../../js/hwpx-inline-object-record.mjs';

const prefix = 'hwpx-chart-series-rename-';

export function createHwpxChartSeriesRenameCommands(getEditor, available) {
  let sequence = 0;
  let retained;

  return {
    reset() {
      retained = undefined;
    },
    handle(message) {
      const editor = getEditor();
      if (message.kind === prefix + 'release') {
        if (retained && retained.editor === editor && retained.key === message.key)
          retained = undefined;
        return { kind: message.kind };
      }
      if (!available()) throw Error('HwpxChartSeriesRenameUnavailable');
      if (message.kind !== prefix + 'capture') throw Error('InvalidChartSeriesRenameCommand');
      const { section, wrapper, plotNode, seriesNode } = inlineInsertRecord(message.target, [
        'section',
        'wrapper',
        'plotNode',
        'seriesNode',
      ]);
      retained = undefined;
      const capture = editor.captureHwpxChartSeriesRename(section, wrapper, plotNode, seriesNode);
      const key = String(++sequence);
      retained = { editor, capture, key };
      return { kind: message.kind, key, capture, historyRevision: editor.historyRevision() };
    },
    apply(message) {
      const owned = retained;
      if (!available() || !owned || owned.editor !== getEditor() || owned.key !== message.key)
        throw Error('StaleChartSeriesRename');
      retained = undefined;
      return owned.editor.renameHwpxChartSeries(owned.capture, message.change);
    },
  };
}
