/** Pure projection/admission helper; no Native lookup by export-count heuristic. */
export function observedChartCreateProfileVersion(
  editor,
  format,
  historyEnabled,
  historyStats,
  poisoned,
  capability = 'chartCreateProfileVersion',
) {
  if (
    format !== 'hwpx' ||
    historyEnabled !== true ||
    historyStats?.protocolVersion !== 2 ||
    poisoned !== false ||
    historyStats?.poisoned === true
  )
    return 0;
  try {
    return editor?.supportsChartCreationAbi?.() === true && editor?.[capability]?.() === 1 ? 1 : 0;
  } catch {
    return 0;
  }
}
export function requireChartCreateProfile(
  editor,
  request,
  format,
  historyEnabled,
  historyStats,
  poisoned,
) {
  if (
    request &&
    Object.hasOwn(request, 'title') &&
    observedChartCreateProfileVersion(
      editor,
      format,
      historyEnabled,
      historyStats,
      poisoned,
      'chartCreateTitleVersion',
    ) !== 1
  )
    throw Error('ChartCreateTitleUnavailable');
  if (
    request?.data &&
    Object.hasOwn(request.data, 'combo') &&
    observedChartCreateProfileVersion(
      editor,
      format,
      historyEnabled,
      historyStats,
      poisoned,
      'chartCreateComboVersion',
    ) !== 1
  )
    throw Error('ChartCreateComboUnavailable');
  if (
    request &&
    Object.hasOwn(request, 'chart') &&
    observedChartCreateProfileVersion(editor, format, historyEnabled, historyStats, poisoned) !== 1
  )
    throw Error('ChartCreateProfileUnavailable');
}

export function requireHwp5ChartCreateTitle(editor, request) {
  if (request && Object.hasOwn(request, 'title') && editor?.chartCreateTitleVersion?.() !== 1)
    throw Error('ChartCreateTitleUnavailable');
}
