// Retain the current UTF-16 positions. Only the two 8-unit field controls
// enclosing a uniquely owned, stored numeric result have no printed glyph.
export function withPrintFormulaResults(content) {
  if (content?.format !== 'hwp5' || !content.formulas?.length || content.formulaErrors?.length)
    return content;
  const byOwner = new Map();
  for (const field of content.formulas) {
    const key = field.section + ':' + field.owner?.paragraph;
    byOwner.set(key, byOwner.has(key) ? null : field);
  }
  const paragraphs = content.paragraphs.map((p) => {
    if (!p.tableCell || p.sourceOffsets?.length !== 3) return p;
    const field = byOwner.get(p.section + ':' + p.paragraph);
    const [start, open, close] = p.sourceOffsets;
    if (
      !field ||
      field.derived !== false ||
      !Number.isSafeInteger(field.beginElement) ||
      field.beginElement < 0 ||
      typeof field.last_result !== 'string' ||
      !/^[-+]?[0-9]+(?:,[0-9]{3})*(?:\.[0-9]+)?$/u.test(field.last_result) ||
      p.text !== '«' + field.last_result + '»' ||
      start.at !== 0 ||
      start.source !== 0 ||
      open.at !== 1 ||
      open.source !== 8 ||
      close.at !== p.text.length ||
      close.source !== close.at + 14
    )
      return p;
    return { ...p, printFormulaResult: field.last_result };
  });
  return { ...content, paragraphs };
}
