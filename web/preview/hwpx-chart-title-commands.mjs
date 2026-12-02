import { inlineInsertRecord } from '../../js/hwpx-inline-object-record.mjs';

const prefix = 'hwpx-chart-title-';

export function createHwpxChartTitleCommands(getEditor, available) {
  let sequence = 0n;
  let retained;

  return {
    reset() {
      retained = undefined;
    },
    handle(message) {
      const editor = getEditor();
      if (message.kind === prefix + 'release') {
        if (retained?.editor === editor && retained?.key === message.key) retained = undefined;
        return { kind: message.kind };
      }
      if (!available()) throw Error('HwpxChartTitleEditUnavailable');
      if (message.kind !== prefix + 'capture') throw Error('InvalidChartTitleCommand');
      const { section, wrapper } = inlineInsertRecord(message.target, ['section', 'wrapper']);
      retained = undefined;
      const capture = editor.captureHwpxChartTitle(section, wrapper);
      const historyRevision = editor.historyRevision();
      const key = String(++sequence);
      retained = { editor, capture, key, historyRevision };
      return {
        kind: message.kind,
        key,
        capture: {
          section: capture.section,
          wrapper: capture.wrapper,
          title: capture.title,
          maxBytes: capture.maxBytes,
          ...(capture.titleCanChangePresence === true ? { titleCanChangePresence: true } : {}),
        },
        historyRevision,
      };
    },
    apply(message) {
      const owned = retained;
      if (
        !available() ||
        !owned ||
        owned.editor !== getEditor() ||
        owned.key !== message.key ||
        owned.editor.historyRevision() !== owned.historyRevision
      )
        throw Error('StaleChartTitle');
      retained = undefined;
      return owned.editor.editHwpxChartTitle(owned.capture, message.change);
    },
  };
}
