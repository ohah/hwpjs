import { olePresentation } from './ole-presentation.mjs';
import { hwp5ChartAnchorIndex } from './hwp5-chart-anchor.mjs';
import { matchesHwp5OwnerGeometry } from './hwp5-chart-roots.mjs';
import { hwp5DrawingGeometry } from './hwp5-drawing-geometry.mjs';

const key = (section, node) => `${section}:${node}`;
const ole = 0x246f6c65;

// Table 119, observed 32-bit attribute layout. Content aspect and no moniker.
// An equation without BinData still occupies the original inline frame.
function frameKind({ owner, resource }) {
  if (!owner || owner.ole_layout !== 'observed26' || owner.opaque_tail_bytes !== 0) return null;
  const equation =
    owner.geometry?.flags === 0x0c2a2211 &&
    Number.isSafeInteger(owner.attributes) &&
    owner.attributes >= 0x40001 &&
    owner.attributes <= 0x40001 + (101 << 9) &&
    (owner.attributes & 511) === 1;
  if (
    owner.ordinal === 0 &&
    resource?.state === 'unavailable' &&
    resource.error_name === 'InvalidOleBinaryReference' &&
    equation
  )
    return 'empty-equation';
  if (
    resource?.state !== 'unresolved_ole' ||
    !Number.isSafeInteger(owner.ordinal) ||
    owner.ordinal < 1 ||
    owner.ordinal > 65535
  )
    return null;
  if (equation) return 'stored-equation';
  if (owner.attributes === 1) return 'floating';
  if (owner.attributes === 0x30001 && owner.geometry?.flags === 0x042a2211) return 'static';
  return null;
}

// The caller identifies a component. Only the current native owner selects the stored data.
export function readHwp5OlePreview(editor, section, node, detail) {
  const matches = editor
    .hwp5ChartCandidates()
    .candidates.filter((c) => c.section === section && c.owner?.component_node === node);
  if (matches.length !== 1) throw Error('OlePreviewUnavailable');
  const kind = frameKind(matches[0]);
  const floating =
    kind === 'floating' && matches[0].resource.error_name === 'ChartOOXMLUnavailable';
  if (!floating && !['static', 'stored-equation'].includes(kind))
    throw Error('OlePreviewUnavailable');
  const { owner } = matches[0];
  if (
    !Number.isSafeInteger(node) ||
    node < 0 ||
    !Number.isSafeInteger(owner.ole_node) ||
    owner.ole_node <= node ||
    owner.geometry.rotation_angle !== 0
  )
    throw Error('OlePreviewUnavailable');
  return olePresentation(
    editor.binaryResource(owner.ordinal, { maxBytes: 32 * 1024 * 1024 }),
    'CONTENT',
    floating ? detail : undefined,
  );
}

// A frame is not a chart or an edit target.
export function hwp5OlePlaceholders(content) {
  const roots = (content.hwp5Drawings ?? []).filter((root) => root.source?.kind_id === ole);
  if (!roots.length || content.oles?.length) return null;
  const candidates = new Map(),
    paragraphs = new Map(),
    anchors = new Map();
  for (const candidate of content.hwp5ChartUnresolved ?? []) {
    const { section, owner } = candidate;
    const kind = frameKind(candidate);
    if (!kind) return null;
    const id = key(section, owner.control_node);
    if (candidates.has(id)) return null;
    candidates.set(id, {
      owner,
      kind,
      floatingChart:
        kind === 'floating' && candidate.resource.error_name === 'ChartOOXMLUnavailable',
    });
  }
  for (const row of content.paragraphs ?? []) {
    const id = key(row.section, row.paragraph);
    if (paragraphs.has(id)) return null;
    paragraphs.set(id, row);
  }
  const frames = [];
  for (const root of roots) {
    const { section, controlNode, componentNode, hostParagraph, anchorUnit, source, anchor } = root;
    const id = key(section, controlNode),
      { owner, kind, floatingChart } = candidates.get(id) ?? {};
    const paragraph = key(section, hostParagraph),
      row = paragraphs.get(paragraph);
    if (
      !owner?.geometry ||
      owner.component_node !== componentNode ||
      source.control_node !== controlNode ||
      source.component_node !== componentNode ||
      owner.paragraph_node !== source.paragraph_node ||
      owner.paragraph !== hostParagraph ||
      owner.ole_node <= componentNode ||
      !Number.isSafeInteger(owner.ole_node) ||
      !matchesHwp5OwnerGeometry(source, owner.geometry) ||
      !matchesHwp5OwnerGeometry(owner.geometry, source) ||
      anchor?.control_node !== controlNode ||
      anchor.component_node !== componentNode ||
      anchor.paragraph !== hostParagraph ||
      anchor.current_unit !== owner.current_unit ||
      anchor.source_unit !== owner.source_unit ||
      (kind === 'stored-equation' && row?.tableCell
        ? !equationCell(content, row, owner)
        : row?.selectionOwner !== `section:${section}:body`) ||
      row.clipped ||
      row.text?.[anchorUnit] !== '\ufffc'
    )
      return null;
    candidates.delete(id);
    try {
      if (!anchors.has(paragraph)) anchors.set(paragraph, hwp5ChartAnchorIndex(row));
      if (anchors.get(paragraph).get(owner.current_unit) !== anchorUnit) return null;
      const frame = hwp5DrawingGeometry(source);
      if (
        frame.geometry.treat_as_character !== (kind !== 'floating') ||
        frame.has_caption ||
        source.rotation_angle !== 0 ||
        frame.geometry.width_relative !== 4 ||
        frame.geometry.height_relative !== 2 ||
        !source.width ||
        !source.height
      )
        return null;
      if (kind === 'stored-equation') frame.object_type = 'EQUATION';
      if (kind === 'static' || kind === 'stored-equation' || floatingChart)
        frame.binary_item_id = `hwp5-ole:${owner.ordinal}`;
      // The page engine keys root objects by their component, not their child record.
      frames.push({ section, oleNode: componentNode, hostParagraph, anchorUnit, source: frame });
    } catch {
      return null;
    }
  }
  return candidates.size ? null : frames;
}

// The OLE control and the paragraph that contains it must both belong to this
// cell. A table marker alone does not grant body or drawing ownership.
function equationCell(content, row, owner) {
  const binding = row?.tableCell;
  if (
    !binding ||
    row.selectionOwner != null ||
    row.currentReference?.kind !== 'original' ||
    row.currentReference.section !== row.section ||
    row.currentReference.id !== String(owner.paragraph_node)
  )
    return false;
  const tables = content.tables?.filter(
    (t) => t.section === row.section && t.tableNode === binding.tableNode,
  );
  const table = tables?.[0];
  if (
    tables?.length !== 1 ||
    table.partial ||
    table.anchorSource?.table_record_node !== table.tableNode
  )
    return false;
  const cells = table.cells?.filter((c) => c.listNode === binding.listNode);
  const cell = cells?.[0];
  if (
    cells?.length !== 1 ||
    cell.row !== binding.row ||
    cell.column !== binding.column ||
    cell.paragraphs?.filter((n) => n === row.paragraph).length !== 1
  )
    return false;
  const flows = content.currentParagraphFlows?.filter(
    (f) => f.section === row.section && f.paragraph === row.paragraph,
  );
  const flow = flows?.[0];
  return (
    Number.isSafeInteger(table.anchorSource.control_node) &&
    Number.isSafeInteger(cell.listNode) &&
    flows?.length === 1 &&
    flow.host === 'table_cell' &&
    flow.generated === false &&
    flow.parent_node === table.anchorSource.control_node &&
    flow.list_node === cell.listNode &&
    flow.source_node === owner.paragraph_node
  );
}
