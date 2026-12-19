// The reader opts in for print. Keep default SDK replies and older modules
// unchanged. An absent proof and a proven absence of a title are distinct.
export function projectChartPrintTitle(data, options) {
  const source = data.print_title_source;
  if (options?.includePrintTitleSource !== true || source == null) {
    delete data.print_title_source;
    return;
  }
  const node = source.owner_node;
  if (
    typeof source !== 'object' ||
    Array.isArray(source) ||
    Object.keys(source).length !== 1 ||
    (node !== null && (!Number.isSafeInteger(node) || node <= 0 || node > 0xffffffff))
  )
    throw Error('InvalidChartPrintTitleSource');
}
