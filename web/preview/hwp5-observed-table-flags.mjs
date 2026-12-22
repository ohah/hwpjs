// TABLE bits whose meaning is still unknown, but which are set in the public
// noori, chart, software and table-bug originals. Their paired HWPX files carry
// no matching attribute, the known page-break, header and adjust values agree,
// and the verified layouts of those originals never needed these bits.
const OBSERVED_NEUTRAL_FLAGS = 0x0a07ff50;

// Whether output may use the ordinary table layout although these sources stay
// unverified. Any other bit, an object tail, or a stored formula result whose
// field delimiters would be printed keeps the document out of print.
export function hasOnlyObservedNeutralTableFlags(content, evidence) {
  if (
    !evidence.length ||
    evidence.some(
      ({ unknownTableFlags: flags, objectExtraBytes }) =>
        !Number.isInteger(flags) ||
        flags <= 0 ||
        (flags & ~OBSERVED_NEUTRAL_FLAGS) !== 0 ||
        objectExtraBytes !== undefined,
    ) ||
    content.formulaErrors?.length
  )
    return false;
  if (content.paragraphs.some(isUnresolvedFormulaResult)) return false;
  if (!content.formulas?.length) return true;
  const printed = new Set(
    content.paragraphs
      .filter((p) => p.printFormulaResult !== undefined)
      .map((p) => `${p.section}:${p.paragraph}`),
  );
  return content.formulas.every((f) => printed.has(`${f.section}:${f.owner?.paragraph}`));
}

// A cell that holds only a number between field controls, but whose formula was
// not matched. Typed « and » have no source offsets of their own.
function isUnresolvedFormulaResult(p) {
  return (
    Boolean(p.tableCell && p.sourceOffsets?.length) &&
    p.printFormulaResult === undefined &&
    /^«[-+]?[0-9][0-9,.]*»$/u.test(p.text)
  );
}
