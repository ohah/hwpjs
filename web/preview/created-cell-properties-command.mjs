import { captureCreatedCellPropertiesRequest } from '../../js/created-cell-properties.mjs';
/** Selection lease is captured by Surface/Core; Native certifies the generated owner. */
export function applyCreatedCellPropertiesCommand(
  editor,
  format,
  historyEnabled,
  historyPoisoned,
  documentWindow,
  message,
) {
  if (
    !editor ||
    !historyEnabled ||
    historyPoisoned ||
    editor.historyStats?.()?.protocolVersion !== 2
  )
    throw Error('CreatedCellPropertiesUnavailable');
  if (
    !['hwp5', 'hwpx'].includes(format) ||
    documentWindow ||
    editor.supportsCreatedCellProperties?.() !== true
  )
    throw Error('CreatedCellPropertiesUnavailable');
  const appearance = Object.getOwnPropertyDescriptor(message, 'appearance');
  if ('appearance' in message && (!appearance?.enumerable || !Object.hasOwn(appearance, 'value')))
    throw Error('InvalidCreatedCellProperties');
  const request = captureCreatedCellPropertiesRequest({
    section: message.section,
    identity: message.identity,
    row: message.row,
    column: message.column,
    expected: message.expected,
    ...(message.size === undefined ? {} : { size: message.size }),
    ...(appearance?.value === undefined ? {} : { appearance: appearance.value }),
    ...(Object.hasOwn(message, 'verticalAlignment')
      ? { verticalAlignment: message.verticalAlignment }
      : {}),
  });
  if (
    request.verticalAlignment !== undefined &&
    editor.supportsCreatedCellVerticalAlignment?.() !== true
  )
    throw Error('CreatedCellVerticalAlignmentUnavailable');
  if (
    request.appearance &&
    Object.hasOwn(request.appearance, 'diagonal') &&
    editor.supportsCreatedCellDiagonal?.() !== true
  )
    throw Error('CreatedCellDiagonalUnavailable');
  return editor.editCreatedCellProperties(request);
}
