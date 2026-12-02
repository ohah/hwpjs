// Worker and application projections can clone the two inventories independently.
export function sameGroupedCurveTextOwner(rendered, typed) {
  const item = rendered?.source,
    source = typed?.source;
  const text = item?.text;
  return Boolean(
    text &&
    source?.text &&
    [text.node, text.list_node, item.node].every(
      (node) => Number.isSafeInteger(node) && node >= 0,
    ) &&
    rendered.section === typed.section &&
    rendered.curveNode === typed.curveNode &&
    rendered.curveNode === item.node &&
    item.node === source.node &&
    text.node === source.text.node &&
    text.list_node === source.text.list_node &&
    rendered.hostParagraph === typed.hostParagraph &&
    rendered.anchorUnit === typed.anchorUnit,
  );
}
