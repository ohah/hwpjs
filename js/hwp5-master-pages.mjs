const uint = (value, max = 0xffffffff) => Number.isInteger(value) && value >= 0 && value <= max;

/** The master pages of a section: the sides they are for and the numbers they show. */
export function decodeHwp5MasterPages(bytes) {
  const report = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  if (report === null) return null;
  const trailing = report.last_page ?? report.numbered_page;
  if (
    !uint(report.flags) ||
    !uint(report.first_node) ||
    !uint(report.end_node) ||
    report.first_node >= report.end_node ||
    !Array.isArray(report.pages) ||
    (report.numbered_page != null &&
      (report.last_page != null ||
        !uint(report.numbered_page.page_number, 0xfffffffc) ||
        report.numbered_page.page_number === 0)) ||
    (report.last_page != null && (report.last_page.page_number ?? 0) !== 0) ||
    (trailing != null &&
      (!uint(trailing.first_node) ||
        !uint(trailing.end_node) ||
        trailing.first_node < report.end_node ||
        trailing.first_node >= trailing.end_node ||
        report.pages.at(-1)?.side !== 'other')) ||
    report.pages.some(
      (page) =>
        !['both', 'even', 'odd', 'other'].includes(page?.side) ||
        typeof page.empty !== 'boolean' ||
        typeof page.objects !== 'boolean' ||
        !Array.isArray(page.numbers) ||
        page.numbers.some(
          (number) =>
            typeof number?.total !== 'boolean' ||
            !uint(number.format, 255) ||
            ![number.symbol, number.prefix, number.suffix].every((unit) => uint(unit, 0xffff)),
        ),
    )
  )
    throw new Error('InvalidHwp5MasterPages');
  return report;
}
