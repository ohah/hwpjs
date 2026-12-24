// Current style flags supplement explicit paragraph breaks without mutating
// the native flow snapshot or assigning physical pages in the reader. Where the
// page has one column, the next column is on the next page.
export function paragraphStylePageBreaks(content) {
  if (
    (content?.format !== 'hwpx' && content?.format !== 'hwp5') ||
    !Array.isArray(content.paragraphs) ||
    !Array.isArray(content.paragraphFlows)
  )
    return content;
  const selected = new Set(
    content.paragraphs
      .filter((p) => p.paragraphShape?.breakSettings?.page_break_before === true)
      .map((p) => `${p.section}:${p.paragraph}`),
  );
  let changed = false;
  const paragraphFlows = content.paragraphFlows.map((flow) => {
    if (flow.top_level !== true) return flow;
    const singleColumnBreak =
      flow.column_break === true &&
      flow.single_column === true &&
      flow.column_declaration?.count === 1;
    const styled = flow.page_break !== true && selected.has(`${flow.section}:${flow.paragraph}`);
    if (!singleColumnBreak && !styled) return flow;
    changed = true;
    return { ...flow, page_break: true, ...(singleColumnBreak ? { column_break: false } : {}) };
  });
  return changed ? { ...content, paragraphFlows } : content;
}
