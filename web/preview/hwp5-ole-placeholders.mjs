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
  if (
    owner.ordinal === 0 &&
    resource?.state === 'unavailable' &&
    resource.error_name === 'InvalidOleBinaryReference' &&
    owner.geometry?.flags === 0x0c2a2211 &&
    Number.isSafeInteger(owner.attributes) &&
    owner.attributes >= 0x40001 &&
    owner.attributes <= 0x40001 + (101 << 9) &&
    (owner.attributes & 511) === 1
  )
    return 'empty-equation';
  if (
    resource?.state !== 'unresolved_ole' ||
    !Number.isSafeInteger(owner.ordinal) ||
    owner.ordinal < 1 ||
    owner.ordinal > 65535
  )
    return null;
  if (owner.attributes === 1) return 'floating';
  if (owner.attributes === 0x30001 && owner.geometry?.flags === 0x042a2211) return 'static';
  return null;
}

// The caller identifies a component. Only the current native owner selects the stored data.
export function readHwp5OlePreview(editor, section, node) {
  const matches = editor
    .hwp5ChartCandidates()
    .candidates.filter((c) => c.section === section && c.owner?.component_node === node);
  if (matches.length !== 1 || frameKind(matches[0]) !== 'static')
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
    candidates.set(id, { owner, kind });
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
      { owner, kind } = candidates.get(id) ?? {};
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
      row?.selectionOwner !== `section:${section}:body` ||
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
      if (kind === 'static') frame.binary_item_id = `hwp5-ole:${owner.ordinal}`;
      // The page engine keys root objects by their component, not their child record.
      frames.push({ section, oleNode: componentNode, hostParagraph, anchorUnit, source: frame });
    } catch {
      return null;
    }
  }
  return candidates.size ? null : frames;
}
