import { validateHwp5MasterPageSources } from '../../js/hwp5-master-page-sources.mjs';

/** Original declarations bound to current ownership; no page selection inferred. */
export function attachHwp5MasterPages(editor, content) {
  content.masterPageSources = [];
  content.masterPageSourceErrors = [];
  content.masterPageRanges = [];
  if (!editor) return content;
  const flows = content.currentParagraphFlows ?? [];
  for (const section of new Set(
    flows.filter((row) => row.host === 'master_page').map((row) => row.section),
  )) {
    try {
      const sources = validateHwp5MasterPageSources(editor.masterPageSources(section));
      const members = flows.filter((row) => row.section === section && row.host === 'master_page');
      const matches = (source, row) =>
        row.list_node === source.list_node && row.parent_node === source.owner_node;
      if (
        sources.some((source) => !members.some((row) => matches(source, row))) ||
        members.some((row) => !sources.some((source) => matches(source, row)))
      )
        throw new Error('Hwp5MasterPageBindingMismatch');
      content.masterPageSources.push(...sources.map((row) => ({ ...row, section })));
      const report = editor.masterPages?.(section);
      if (report)
        content.masterPageRanges.push({
          section,
          first: report.first_node,
          end: report.end_node,
          objects: report.pages.some((page) => page.objects),
        });
      // The body is between the two lists. Keep their ranges disjoint.
      const trailing = report?.last_page ?? report?.numbered_page;
      if (trailing)
        content.masterPageRanges.push({
          section,
          first: trailing.first_node,
          end: trailing.end_node,
          // The native reader has validated a separate last or numbered list.
          ...(report.pages.length === sources.length + 1 &&
            report.pages.at(-1)?.side === 'other' && { trailingFlags: report.flags }),
          objects: true,
        });
    } catch (error) {
      content.masterPageSourceErrors.push({ section, error: error.message });
    }
  }
  return content;
}
