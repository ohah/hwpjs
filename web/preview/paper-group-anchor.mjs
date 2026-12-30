// A pair of paper-relative groups can initially occupy the same space.
// The first group's own wrap can push its anchor text to the next page.
// Keep that group's original paper, while the later group follows its text.
function paperGroup(source) {
  const { position, geometry, flow } = source ?? {};
  const flags = position?.flags,
    relations = position?.relations;
  return (
    source?.group_context === null &&
    geometry?.treat_as_character === false &&
    geometry.width_relative === 4 &&
    geometry.height_relative === 2 &&
    flow?.text_wrap === 1 &&
    flags?.[1] === false &&
    flags[2] === true &&
    (flags[3] === false || flags[3] === null) &&
    relations?.[0] === 0 &&
    relations[1] === 0 &&
    relations[2] === 0 &&
    relations[3] === 0
  );
}

export function initialGroupPapers(roots, placed, pages) {
  const held = new Map();
  for (let i = 1; i < roots.length; i++) {
    const first = roots[i - 1],
      second = roots[i];
    if (
      first.section !== second.section ||
      first.hostParagraph >= second.hostParagraph ||
      !(first.anchorUnit > 0) ||
      !paperGroup(first.source) ||
      !paperGroup(second.source)
    )
      continue;
    const left = placed[i - 1],
      right = placed[i];
    if (
      left.containerNode !== first.containerNode ||
      right.containerNode !== second.containerNode ||
      left.pageOrdinal !== right.pageOrdinal ||
      left.columnOrdinal !== 0 ||
      right.columnOrdinal !== 0
    )
      continue;
    const a = left.rectangle,
      b = right.rectangle;
    if (
      a.y + a.height <= b.y ||
      b.y + b.height <= a.y ||
      a.x + a.width <= b.x ||
      b.x + b.width <= a.x
    )
      continue;
    const page = pages.find((p) => p.ordinal === left.pageOrdinal);
    if (page?.columns?.length === 1 && page.paper)
      held.set(first.containerNode, {
        pageOrdinal: left.pageOrdinal,
        rectangle: page.paper,
        unit: first.anchorUnit,
      });
  }
  return held;
}

// Return a projection for the group and its children. Caret and selection
// still use the original text row at its actual location.
export function paperGroupHost(host, drawing) {
  const paper = host.reservedGroupPaper;
  if (
    !paper ||
    host.pageOrdinal !== paper.pageOrdinal + 1 ||
    host.columnOrdinal !== 0 ||
    !Number.isSafeInteger(host.reservedGroupRoot) ||
    drawing.source?.container_node !== host.reservedGroupRoot ||
    drawing.anchorUnit !== paper.unit ||
    !paperGroup(drawing.source)
  )
    return host;
  return {
    ...host,
    pageOrdinal: paper.pageOrdinal,
    referenceBoxes: { ...host.referenceBoxes, paper: paper.rectangle },
  };
}
