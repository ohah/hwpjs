import { cellPlacement, insertionBox, pendingBox } from './hwp5-inline-cell-box.mjs';

export function hwp5ChartCellBox(content, target) {
  if (content?.cellChartInsertionAvailable !== true) return null;
  const grids = content.mergedCellChartInsertionAvailable === true ? new Map() : undefined;
  return insertionBox(content, target, grids);
}

export function hwp5PendingChartBox(content, caret) {
  return content?.cellChartInsertionAvailable === true ? pendingBox(content, caret) : null;
}

// One physical GSO, its direct component and the spec24 OLE must belong
// to the current LIST member. A cell target never promotes the outer table.
export function hwp5CellChartOwner(content, row, target, flow = undefined) {
  return hwp5ChartCellReference(content, row, target, flow, new Map()) !== null;
}

export function hwp5ChartCellReference(content, row, target, flow, grids) {
  const cell = row?.tableCell;
  const owner = target?.owner;
  const frame = target?.frame;
  const g = frame?.geometry;
  if (
    content?.format !== 'hwp5' ||
    content.limited ||
    content.window ||
    !cell ||
    !Array.isArray(content.tables) ||
    !Array.isArray(content.paragraphs) ||
    row.clipped ||
    row.tableCaption ||
    row.noteBody ||
    row.pageArea ||
    row.selectionOwner != null ||
    row.text?.[target?.anchorUnit] !== '\ufffc' ||
    target.section !== row.section ||
    target.paragraph !== row.paragraph ||
    !Number.isSafeInteger(target.physicalParagraphNode) ||
    row.currentReference?.id !== String(target.physicalParagraphNode) ||
    owner?.paragraph_node !== target.physicalParagraphNode ||
    owner.paragraph !== row.paragraph ||
    owner.control_node !== target.controlNode ||
    owner.component_node !== target.componentNode ||
    owner.ole_node !== target.oleNode ||
    owner.component_node !== owner.control_node + 1 ||
    owner.ole_node !== owner.component_node + 1 ||
    owner.ole_layout !== 'spec24' ||
    owner.attributes !== 1 ||
    owner.opaque_tail_bytes !== 0 ||
    owner.geometry?.flags !== 0xa0315 ||
    g?.treat_as_character !== true ||
    g.horizontal_offset !== 0 ||
    g.vertical_offset !== 0 ||
    frame.has_caption !== false ||
    frame.out_margin?.length !== 4 ||
    !frame.out_margin.every((value) => value === 0)
  )
    return null;
  if (!flow) {
    const flows = content.currentParagraphFlows?.filter(
      (entry) => entry.section === row.section && entry.paragraph === row.paragraph,
    );
    if (flows?.length !== 1) return null;
    flow = flows[0];
  }
  if (
    flow.host !== 'table_cell' ||
    flow.top_level !== false ||
    flow.source_node !== owner.paragraph_node ||
    flow.list_node !== cell.listNode ||
    flow.section !== row.section ||
    flow.paragraph !== row.paragraph
  )
    return null;
  const placement = cellPlacement(content, row, false, 3, grids);
  if (!placement) return null;
  const { box, reference, run } = placement;
  if (
    run
      ? run.units.get(target) !== owner.current_unit || !run.units.has(target)
      : owner.control_node !== owner.paragraph_node + 3 || owner.current_unit !== target.anchorUnit
  )
    return null;
  return g.width > 0 && g.height > 0 && g.width <= box.width && g.height <= box.height
    ? reference
    : null;
}
