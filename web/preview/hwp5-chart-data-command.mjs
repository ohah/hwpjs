import { inlineInsertRecord } from '../../js/hwpx-inline-object-record.mjs';
import { checkedHwp5LiteralEdits } from '../../js/hwp5-chart-literal-edit.mjs';
const record = (input, required, optional) => {
  const value = inlineInsertRecord(input, Object.keys(input));
  if (
    required.some((k) => !Object.hasOwn(value, k)) ||
    Object.keys(value).some((k) => ![...required, ...optional].includes(k))
  )
    throw Error('InvalidChartDataCommand');
  return value;
};
/** Owned per runtime. A key never contains or substitutes for a Native witness. */
export function createHwp5ChartDataCommands(getEditor, writable) {
  const leases = new Map();
  let sequence = 0,
    lastEditor,
    retainedBytes = 0;
  const drop = (key) => {
    retainedBytes -= leases.get(key).bytes;
    leases.delete(key);
  };
  const requireEditor = () => {
    const editor = getEditor();
    if (editor !== lastEditor) {
      leases.clear();
      retainedBytes = 0;
      lastEditor = editor;
    }
    if (!writable() || editor?.supportsHwp5ChartLiteralEditAbi?.() !== true)
      throw Error('Hwp5ChartLiteralEditUnavailable');
    return editor;
  };
  return {
    reset() {
      leases.clear();
      retainedBytes = 0;
      lastEditor = undefined;
    },
    capture(message) {
      const m = record(message, ['kind', 'section', 'controlNode'], ['origin', 'requestId']);
      const editor = requireEditor();
      const capture = editor.captureHwp5ChartData(m.section, m.controlNode);
      const encoder = new TextEncoder();
      const bytes =
        encoder.encode(JSON.stringify(capture.literals)).length +
        (typeof capture.chartTitle === 'string' ? encoder.encode(capture.chartTitle).length : 0) +
        (capture.rightValueAxisBounds
          ? capture.rightValueAxisBounds.min.length + capture.rightValueAxisBounds.max.length
          : 0);
      if (bytes > 16 * 1024 * 1024) throw Error('ChartLiteralLeaseLimit');
      while (leases.size && (leases.size >= 128 || retainedBytes + bytes > 16 * 1024 * 1024))
        drop(leases.keys().next().value);
      const leaseKey = String(++sequence);
      leases.set(leaseKey, { editor, capture, bytes });
      retainedBytes += bytes;
      return {
        kind: m.kind,
        requestId: m.requestId,
        section: m.section,
        controlNode: m.controlNode,
        leaseKey,
        literals: capture.literals,
        profile: capture.profile,
        ...(capture.chartKind === undefined ? {} : { chartKind: capture.chartKind }),
        ...(capture.barDirection === undefined ? {} : { barDirection: capture.barDirection }),
        ...(capture.barGrouping === undefined ? {} : { barGrouping: capture.barGrouping }),
        ...(capture.lineAreaGrouping === undefined
          ? {}
          : { lineAreaGrouping: capture.lineAreaGrouping }),
        ...(Object.hasOwn(capture, 'chartTitle') ? { chartTitle: capture.chartTitle } : {}),
        ...(Object.hasOwn(capture, 'rightValueAxisBounds')
          ? { rightValueAxisBounds: capture.rightValueAxisBounds }
          : {}),
        ...(capture.chartTitleCanChangePresence === true
          ? { chartTitleCanChangePresence: true }
          : {}),
        ...(capture.seriesRenameAvailable === true ? { seriesRenameAvailable: true } : {}),
        historyRevision: capture.historyRevision,
      };
    },
    async apply(message) {
      const m = record(message, ['kind', 'leaseKey', 'edits'], ['origin', 'requestId']);
      const editor = requireEditor(),
        own = leases.get(m.leaseKey);
      if (!own || own.editor !== editor || !editor.isHwp5ChartDataCurrent(own.capture))
        throw Error('StaleChartLiteralCapture');
      const edits = checkedHwp5LiteralEdits(
        m.edits,
        own.capture.profile,
        own.capture.literals,
        own.capture.seriesRenameAvailable,
        own.capture.chartTitle,
        own.capture.chartTitleCanChangePresence,
        own.capture.rightValueAxisBounds,
        own.capture.chartKind,
        own.capture.barDirection,
        own.capture.barGrouping,
        own.capture.lineAreaGrouping,
      );
      drop(m.leaseKey);
      return editor.editHwp5ChartData(own.capture, edits);
    },
  };
}
